package metadata

import (
	"github.com/simonhull/audiometa"
)

// ExtractAudioMetadata extracts metadata from audio files (e.g., MP3, M4A, M4B).
func ExtractAudio(filePath string) (Extracted, error) {
	meta, err := audiometa.Open(filePath)
	if err != nil {
		return Extracted{}, err
	}
	defer meta.Close()

	artwork, err := meta.ExtractArtwork()
	if err != nil {
		return Extracted{
			Title:         meta.Tags.Title,
			Author:        meta.Tags.Artist,
			Description:   meta.Tags.Description,
			Language:      meta.Tags.Language,
			Publisher:     meta.Tags.Publisher,
			PublishedDate: meta.Tags.Date,
			PageCount:     0, // Not applicable for audio files
			Tags:          []string{},
			CoverBytes:    nil,
			CoverExt:      "", // Assuming artwork is in JPEG format; adjust as needed
			Chapters:      meta.Chapters,
		}, nil
	}
	var (
		artworkData []byte
	)

	if len(artwork) > 0 {
		artworkData = artwork[0].Data
	} else {
		artworkData = nil
	}

	return Extracted{
		Title:         meta.Tags.Title,
		Author:        meta.Tags.Artist,
		Description:   meta.Tags.Description,
		Language:      meta.Tags.Language,
		Publisher:     meta.Tags.Publisher,
		PublishedDate: meta.Tags.Date,
		PageCount:     0, // Not applicable for audio files
		Tags:          []string{},
		CoverBytes:    artworkData,
		CoverExt:      ".jpg", // Assuming artwork is in JPEG format; adjust as needed
		Chapters:      meta.Chapters,
	}, nil
}
