"""Local synthetic artifact checks/rendering. Requires PyMuPDF (fitz); no services."""
from pathlib import Path
import fitz
import os

root = Path(__file__).resolve().parent.parent
pdf = fitz.open(root / "output/pdf/elite-pocket-pt-synthetic-assessment.pdf")
output = Path(os.environ.get("CONSULTATION_PDF_RENDER_DIR", str(root / "tmp/pdfs/final")))
output.mkdir(parents=True, exist_ok=True)
text = "".join(page.get_text() for page in pdf)
assert len(pdf) == 10, "The complete standard sample must fit ten deliberate pages"
assert "PRIVATE NOTE" not in text
for removed in ["Your personal nutrition strategy", "Coach-prescribed sample", "Final prescribed intake", "Prescribed intake", "Maintenance estimate", "Protein energy distribution", "Recommendations that fit your life", "2,400", "160.0 g", "260.0 g"]:
    assert removed not in text, f"Out-of-scope prescription leaked: {removed}"
assert "Professional interpretation" in text or "PROFESSIONAL INTERPRETATION" in text
assert "Take action with Elite Pocket PT" in text
assert "separate paid" in text
assert "1.29 kcal/min" in text
assert "390 breaths" in text
assert "54.0%" in text and "37.0%" in text
assert any(font[3] == "Geist" and pdf.extract_font(font[0])[3] for font in pdf[0].get_fonts())
assert any(image[2:4] == (954, 308) for image in pdf[0].get_images()), "Use the exact standalone website wordmark"
body = pdf[2].get_text()
assert body.count("11.7 kg") == 2 and body.count("68.3 kg") == 2, "Chart and summary mass precision must agree"
assert "11.7 kg" in pdf[1].get_text() and "68.3 kg" in pdf[1].get_text()
metabolic = pdf[4].get_text()
for label in ["30 min", "5 min", "10 min to 15 min", "kcal/day", "2,500", "1,800", "1,780", "1,854", "2,002", "Common zero-based scale"]:
    assert label in metabolic, label
fuel = pdf[5].get_text()
for label in ["Individual result: 0.82", "0.70", "0.85", "1.00", "Fat oxidation reference", "Carbohydrate oxidation reference"]:
    assert label in fuel, label
appendix = pdf[8].get_text()
assert "TECHNICAL APPENDIX" in appendix
for index, page in enumerate(pdf):
    if index != 8:
        assert "jp7-1978" not in page.get_text() and "consultation-assessment-only-v2" not in page.get_text()
        assert "Synthetic development preview" not in page.get_text()
assert "jp7-1978" in appendix and "consultation-assessment-only-v2" in appendix
# Check actual PDF vector positions, independently of the renderer's chart model.
mm = 72 / 25.4
def marker_centres(page, size_mm):
    return sorted((d["rect"].x0 + d["rect"].x1) / 2 / mm for d in page.get_drawings()
                  if d.get("fill") and abs(d["rect"].width / mm - size_mm) < .01
                  and abs(d["rect"].height / mm - size_mm) < .01)
measured = marker_centres(pdf[4], 3)
assert len(measured) == 1 and abs(measured[0] - (91 + 80 * 1800 / 2500)) < .01
fat_kg = 80 * (495 / 1.065349 - 450) / 100
expected_predictions = sorted([1780, 1853.632, 500 + 22 * (80 - fat_kg)])
predicted = marker_centres(pdf[4], 2.8)
assert len(predicted) == 3
for x, expected in zip(predicted, expected_predictions):
    assert abs(x - (91 + 80 * expected / 2500)) < .01
rer = marker_centres(pdf[5], 4.4)
assert len(rer) == 1 and abs(rer[0] - (23 + 164 * (.82 - .7) / .3)) < .01
for index, page in enumerate(pdf):
    assert "SYNTHETIC SAMPLE" in page.get_text()
    for block in page.get_text("blocks"):
        assert block[0] >= 0 and block[1] >= 0
        assert block[2] <= page.rect.width + 1 and block[3] <= page.rect.height + 1
    page.get_pixmap(matrix=fitz.Matrix(1.2, 1.2)).save(output / f"page-{index + 1:02d}.png")
print(f"PASS: {len(pdf)} pages, official logo, embedded font, consistent mass precision, common-scale vector chart positions, labelled RER, minutes, appendix isolation, raw precision and page bounds.")
