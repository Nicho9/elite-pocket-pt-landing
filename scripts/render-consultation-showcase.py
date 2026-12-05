"""Render complete, unmodified sample PDF pages for the public sales showcase.

Run after generate-consultation-sample.mjs. No imagery is generated or sourced;
each output is a raster rendering of a page in the final synthetic report.
"""
from pathlib import Path
import hashlib
import json
import fitz

root = Path(__file__).resolve().parent.parent
source = root / "output/pdf/elite-pocket-pt-synthetic-assessment.pdf"
output = root / "public/consultations/report"
output.mkdir(parents=True, exist_ok=True)
pdf = fitz.open(source)
pages = []
for name, heading in [
    ("body-composition", "Beyond bodyweight"),
    ("resting-metabolism", "Resting energy, in context"),
    ("fuel-utilisation", "A snapshot of resting fuel use"),
]:
    matches = [(index, page) for index, page in enumerate(pdf) if heading in page.get_text()]
    assert len(matches) == 1, f"Expected one complete {name} page"
    index, page = matches[0]
    assert "SYNTHETIC SAMPLE" in page.get_text()
    target = output / f"{name}.png"
    pixmap = page.get_pixmap(matrix=fitz.Matrix(1440 / page.rect.width, 1440 / page.rect.width), alpha=False)
    pixmap.save(target)
    pages.append({"file": str(target.relative_to(root)), "page": index + 1, "heading": heading,
                  "width": pixmap.width, "height": pixmap.height,
                  "sha256": hashlib.sha256(target.read_bytes()).hexdigest()})
manifest = {"source": str(source.relative_to(root)), "sourceSha256": hashlib.sha256(source.read_bytes()).hexdigest(),
            "method": "Complete PDF page rasterisation; no cropping, compositing or image generation", "pages": pages}
(output / "provenance.json").write_text(json.dumps(manifest, indent=2) + "\n")
print(json.dumps(manifest, indent=2))
