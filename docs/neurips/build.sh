#!/bin/sh
cd "$(dirname "$0")"
pdflatex -interaction=nonstopmode main.tex >/dev/null 2>&1
bibtex main >/dev/null 2>&1
pdflatex -interaction=nonstopmode main.tex >/dev/null 2>&1
pdflatex -interaction=nonstopmode main.tex >/dev/null 2>&1
grep -E "^!|Overfull|Underfull \\\\hbox \(badness 10000|Warning: (Citation|Reference)" main.log | sort -u
pdfinfo main.pdf | grep Pages
