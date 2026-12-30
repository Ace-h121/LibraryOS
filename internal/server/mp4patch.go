package server

import (
	"encoding/binary"
	"io"
	"os"
)

const maxMoovBytes = 32 << 20 // 32 MiB safety cap so malformed headers cannot exhaust memory.

// findStaticVideoTrackOffsets locates the 4-byte "trak" type fields (as file offsets)
// for any video track with <= 1 sample (embedded cover art) inside an MP4/M4B file.
// It uses ReadAt so the caller's seek offset on f is unchanged.
func findStaticVideoTrackOffsets(f *os.File, fileSize int64) []int64 {
	var hdr [16]byte
	for pos := int64(0); pos+8 <= fileSize; {
		if _, err := f.ReadAt(hdr[:8], pos); err != nil {
			return nil
		}
		boxSize, boxHdr := int64(binary.BigEndian.Uint32(hdr[:4])), int64(8)
		boxType := string(hdr[4:8])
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

func scanMoov(moov []byte, moovBase int64) []int64 {
	var offsets []int64
	forEachBox(moov, 0, len(moov), func(typ string, boxStart, hdrLen, boxEnd int) {
		if typ != "trak" {
			return
		}
		if isStaticVideoTrack(moov, boxStart+hdrLen, boxEnd) {
			// The 4-byte "trak" tag is always at boxStart+4 (even for 64-bit extended boxes).
			offsets = append(offsets, moovBase+int64(boxStart)+4)
		}
	})
	return offsets
}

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

// patchedReadSeeker wraps *os.File and replaces 4-byte "trak" tags at patches with "free"
// during reads. File size and all byte offsets stay identical, so HTTP 206 Range requests
// work untouched while WebKitGTK/GStreamer skips 1-frame embedded cover-art video tracks
// that otherwise deadlock seeking.
type patchedReadSeeker struct {
	*os.File
	patches []int64
}

func (p *patchedReadSeeker) Read(buf []byte) (int, error) {
	pos, err := p.File.Seek(0, io.SeekCurrent)
	if err != nil {
		return 0, err
	}
	n, readErr := p.File.Read(buf)
	end := pos + int64(n)
	const freeTag = "free"
	for _, off := range p.patches {
		for i := int64(0); i < 4; i++ {
			if off+i >= pos && off+i < end {
				buf[off+i-pos] = freeTag[i]
			}
		}
	}
	return n, readErr
}
