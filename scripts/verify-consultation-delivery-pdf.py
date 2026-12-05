"""Inspect only the fictional PDF produced by test-consultation-isolated.py."""
from pathlib import Path
import sys
import fitz

source=Path(sys.argv[1])
pdf=fitz.open(source)
output=source.parent/'pages'
output.mkdir(exist_ok=True)
text=''.join(page.get_text() for page in pdf)
assert len(pdf)==10, 'The standard complete report must have ten pages'
for required in ['Alex Sample','1,800','61.123456789','60.987654321','CONFIDENTIAL',
                 'PROFESSIONAL INTERPRETATION','consultation-assessment-only-v2','separate paid']:
    assert required in text,required
for forbidden in ['SYNTHETIC SAMPLE','FICTIONAL ASSESSMENT','Synthetic development preview',
                  'SECOND_TAB_RETAINED','PRIVATE_SENTINEL','SYNTHETIC CALIPER',
                  'Final prescribed intake','Your personal nutrition strategy']:
    assert forbidden not in text,forbidden
for index,page in enumerate(pdf):
    for block in page.get_text('blocks'):
        assert block[0]>=0 and block[1]>=0 and block[2]<=page.rect.width+1 and block[3]<=page.rect.height+1,(index,block)
    page.get_pixmap(matrix=fitz.Matrix(1,1)).save(output/f'page-{index+1:02d}.png')
assert any(font[3]=='Geist' and pdf.extract_font(font[0])[3] for font in pdf[0].get_fonts())
assert any(image[2:4]==(954,308) for image in pdf[0].get_images())
print('PASS: ten-page approved PDF; embedded font and exact brand asset; raw precision; private-note/prescription exclusion; page bounds.')
