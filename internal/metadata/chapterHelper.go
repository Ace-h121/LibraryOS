package metadata

import "github.com/simonhull/audiometa"

type audioChapter struct {
	Index     int     `json:"index"`
	Title     string  `json:"title"`
	StartTime float64 `json:"startSec"` 
	EndTime   float64 `json:"endSec"`  
}

func ListAudioChapters(filepath string) ([]audioChapter, error) {
	meta, err := audiometa.Open(filepath)
	if err != nil {
		return nil, err
	}
	defer meta.Close()

	chapters := []audioChapter{}
	for _, ch := range meta.Chapters {
		chapters = append(chapters, audioChapter{
			Index:     ch.Index,
			Title:     ch.Title,
			StartTime: ch.StartTime.Seconds(),
			EndTime:   ch.EndTime.Seconds(),
		})
	}
	return chapters, nil
}
