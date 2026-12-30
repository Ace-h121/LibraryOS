package server

import (
	"encoding/binary"
	"io"
	"os"
)

const maxMoovBytes = 32 << 20 // 32 MiB safety cap so malformed headers cannot exhaust memory.

// findStaticVideoTrackOffsets locates the 4-byte box type fields (as file offsets)
// that should be rewritten to "free" on the fly when streaming MP4/M4B audio:
//   - any `moov/trak` whose direct `mdia/hdlr` is "vide" with <= 1 sample
//   - any `moov/udta/meta/ilst/covr` embedded artwork atom (qtdemux exposes PNG
//     `covr` atoms as a framerate-less video pad that deadlocks WebKitGTK seeking)
//
// In MP4 (ISO/IEC 14496-12), files are trees of boxes with this header:
//   [4 bytes: big-endian size][4 bytes: ASCII type][...payload...]
// Replacing a box's type with "free" turns it into spec-defined padding without
// changing any box size or file offset (so audio/chapter pointers and HTTP 206
// Range requests stay valid, and the original file on disk is never modified).
//
// It uses ReadAt so the caller's seek offset on f is unchanged.
func findStaticVideoTrackOffsets(f *os.File, fileSize int64) []int64 {
	var hdr [16]byte
	for pos := int64(0); pos+8 <= fileSize; {
		if _, err := f.ReadAt(hdr[:8], pos); err != nil {
			return nil
		}
		boxSize, boxHdr := int64(binary.BigEndian.Uint32(hdr[:4])), int64(8)
		boxType := string(hdr[4:8])
		// Per MP4 spec: size == 1 signals a 64-bit extended size in bytes 8..15;
		// size == 0 means the box extends to the end of the file.
		if boxSize == 1 {
			if pos+16 > fileSize {
				return nil
			}
			if _, err := f.ReadAt(hdr[8:16], pos+8); err != nil {
				return nil
			}
			u := binary.BigEndian.Uint64(hdr[8:16])
			if u > uint64(fileSize-pos) {
				return nil
			}
			boxSize = int64(u)
			boxHdr = 16
		} else if boxSize == 0 {
			boxSize = fileSize - pos
		}
		if boxSize < boxHdr || pos+boxSize > fileSize {
			return nil
		}
		// Only read `moov` (the file's metadata tree); skip large boxes like `mdat` (audio bytes).
		if boxType == "moov" {
			payloadSize := boxSize - boxHdr
			if payloadSize <= 0 || payloadSize > maxMoovBytes {
				return nil
			}
			moov := make([]byte, payloadSize)
			if _, err := f.ReadAt(moov, pos+boxHdr); err != nil {
				return nil
			}
			return scanMoov(moov, pos+boxHdr)
		}
		pos += boxSize
	}
	return nil
}

// forEachBox iterates direct child boxes within buf[start:end].
func forEachBox(buf []byte, start, end int, fn func(typ string, boxStart, hdrLen, boxEnd int)) {
	for pos := start; pos+8 <= end; {
		sz := int(binary.BigEndian.Uint32(buf[pos : pos+4]))
		hdrLen := 8
		typ := string(buf[pos+4 : pos+8])
		if sz == 1 {
			if pos+16 > end {
				return
			}
			u := binary.BigEndian.Uint64(buf[pos+8 : pos+16])
			if u > uint64(end-pos) {
				return
			}
			sz = int(u)
			hdrLen = 16
		} else if sz == 0 {
			sz = end - pos
		}
		if sz < hdrLen || pos+sz > end {
			return
		}
		fn(typ, pos, hdrLen, pos+sz)
		pos += sz
	}
}

// scanMoov inspects direct children of `moov` (whose payload starts at file offset moovBase)
// and collects file offsets of any 4-byte box tags we want to hide as "free".
func scanMoov(moov []byte, moovBase int64) []int64 {
	var offsets []int64
	forEachBox(moov, 0, len(moov), func(typ string, boxStart, hdrLen, boxEnd int) {
		switch typ {
		case "trak":
			if isStaticVideoTrack(moov, boxStart+hdrLen, boxEnd) {
				// The 4-byte "trak" tag is always at boxStart+4 (even for 64-bit extended boxes).
				offsets = append(offsets, moovBase+int64(boxStart)+4)
			}
		case "udta":
			offsets = append(offsets, findCoverArtOffsets(moov, boxStart+hdrLen, boxEnd, moovBase)...)
		}
	})
	return offsets
}

// findCoverArtOffsets walks `udta -> meta -> ilst -> covr` to locate embedded iTunes cover art tags.
func findCoverArtOffsets(buf []byte, start, end int, moovBase int64) []int64 {
	var offsets []int64
	forEachBox(buf, start, end, func(typ string, s, h, e int) {
		if typ != "meta" || s+h+4 > e {
			return
		}
		// `meta` is a FullBox: 4 bytes of version/flags precede its child boxes.
		forEachBox(buf, s+h+4, e, func(typ string, s2, h2, e2 int) {
			if typ != "ilst" {
				return
			}
			forEachBox(buf, s2+h2, e2, func(typ string, s3, _, _ int) {
				if typ == "covr" {
					offsets = append(offsets, moovBase+int64(s3)+4)
				}
			})
		})
	})
	return offsets
}

// isStaticVideoTrack returns true only for a `trak` whose direct `mdia/hdlr` is "vide"
// and whose sample table (`stsz`) has <= 1 sample — i.e., a still cover image, not real video.
func isStaticVideoTrack(buf []byte, start, end int) bool {
	var handler string
	var hasSTSZ bool
	var sampleCount uint32

	forEachBox(buf, start, end, func(typ string, s, h, e int) {
		if typ != "mdia" {
			return
		}
		forEachBox(buf, s+h, e, func(typ string, s2, h2, e2 int) {
			switch typ {
			case "hdlr":
				// FullBox: 4 bytes version/flags + 4 bytes pre_defined + 4 bytes handler_type.
				if s2+h2+12 <= e2 {
					handler = string(buf[s2+h2+8 : s2+h2+12])
				}
			case "minf":
				forEachBox(buf, s2+h2, e2, func(typ string, s3, h3, e3 int) {
					if typ != "stbl" {
						return
					}
					forEachBox(buf, s3+h3, e3, func(typ string, s4, h4, e4 int) {
						// FullBox: 4 bytes version/flags + 4 bytes sample_size + 4 bytes sample_count.
						if typ == "stsz" && s4+h4+12 <= e4 {
							hasSTSZ = true
							sampleCount = binary.BigEndian.Uint32(buf[s4+h4+8 : s4+h4+12])
						}
					})
				})
			}
		})
	})

	return handler == "vide" && hasSTSZ && sampleCount <= 1
}

// patchedReadSeeker wraps *os.File and replaces 4-byte box tags ("trak" or "covr") at
// patches with "free" during reads. File size and all byte offsets stay identical, so
// HTTP 206 Range requests work untouched while WebKitGTK/GStreamer skips static cover
// art that otherwise deadlocks seeking.
//
// `file` is intentionally a named field (NOT embedded) so (*os.File).WriteTo is not
// promoted — otherwise http.ServeContent's io.CopyN uses sendfile(2) on real TCP
// connections and completely bypasses Read().
type patchedReadSeeker struct {
	file    *os.File
	patches []int64
}

func (p *patchedReadSeeker) Seek(offset int64, whence int) (int64, error) {
	return p.file.Seek(offset, whence)
}

func (p *patchedReadSeeker) Read(buf []byte) (int, error) {
	pos, err := p.file.Seek(0, io.SeekCurrent)
	if err != nil {
		return 0, err
	}
	n, readErr := p.file.Read(buf)
	end := pos + int64(n)
	const freeTag = "free"
	// Patch byte-by-byte so arbitrary Read() boundaries or HTTP Range slices
	// that split right across a 4-byte tag still get rewritten accurately.
	for _, off := range p.patches {
		for i := int64(0); i < 4; i++ {
			if off+i >= pos && off+i < end {
				buf[off+i-pos] = freeTag[i]
			}
		}
	}
	return n, readErr
}
