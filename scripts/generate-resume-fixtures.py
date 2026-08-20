#!/usr/bin/env python3
"""Generate binary resume fixtures for the resume-text-extractor tests.

Run once to (re)create the committed binary fixtures:
    python3 scripts/generate-resume-fixtures.py
"""
from pathlib import Path

from docx import Document
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas

FIXTURES_DIR = Path(__file__).resolve().parent.parent / "src" / "server" / "services" / "fixtures"

RESUME_LINES = [
    "Jane Developer",
    "jane.developer@example.com",
    "(555) 123-4567",
    "San Francisco, CA",
    "",
    "SUMMARY",
    "Senior software engineer with 8 years of experience building web applications.",
    "",
    "SKILLS",
    "React, Node.js, PostgreSQL, AWS, Docker, TypeScript, GraphQL",
    "",
    "EXPERIENCE",
    "Senior Software Engineer - Acme Corp (2020 - Present)",
    "Led migration of monolith to microservices using Docker and Kubernetes.",
    "Software Engineer - Beta Inc (2017 - 2020)",
    "Built REST APIs in Node.js and Python.",
    "",
    "EDUCATION",
    "B.S. Computer Science - State University (2013 - 2017)",
]


def generate_pdf(path: Path) -> None:
    c = canvas.Canvas(str(path), pagesize=letter)
    width, height = letter
    y = height - 72
    for line in RESUME_LINES:
        c.drawString(72, y, line)
        y -= 18
    c.showPage()
    c.save()


def generate_docx(path: Path) -> None:
    doc = Document()
    for line in RESUME_LINES:
        if line == "":
            doc.add_paragraph("")
        else:
            doc.add_paragraph(line)
    doc.save(str(path))


def generate_txt(path: Path) -> None:
    path.write_text("\n".join(RESUME_LINES) + "\n", encoding="utf-8")


def main() -> None:
    FIXTURES_DIR.mkdir(parents=True, exist_ok=True)
    generate_pdf(FIXTURES_DIR / "sample-resume.pdf")
    generate_docx(FIXTURES_DIR / "sample-resume.docx")
    generate_txt(FIXTURES_DIR / "sample-resume.txt")
    for f in sorted(FIXTURES_DIR.iterdir()):
        print(f"Wrote {f} ({f.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
