package metadata

import (
	"bufio"
	"bytes"
	"io"
	"os"
	"regexp"
	"strings"
)

var htmlTitleRe = regexp.MustCompile(`(?is)<title[^>]*>(.*?)</title>`)

func extractText(filePath, format string) (Extracted, error) {
	f, err := os.Open(filePath)
	if err != nil {
		return Extracted{}, err
	}
	defer f.Close()

	head, err := io.ReadAll(io.LimitReader(f, 64<<10))
	if err != nil {
		return Extracted{}, err
	}

	out := Extracted{}

	switch format {
	case "html":
		if m := htmlTitleRe.FindSubmatch(head); len(m) == 2 {
			out.Title = stripSimpleHTML(string(m[1]))
		}
	case "md":
		scanner := bufio.NewScanner(bytes.NewReader(head))
		for scanner.Scan() {
			line := strings.TrimSpace(scanner.Text())
			if strings.HasPrefix(line, "# ") {
				out.Title = strings.TrimSpace(strings.TrimPrefix(line, "# "))
				break
			}
		}
	}

	return out, nil
}
