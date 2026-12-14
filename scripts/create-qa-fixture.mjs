import { mkdir, writeFile } from 'node:fs/promises';
const objects = [
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
];
const content = 'BT /F1 16 Tf 50 730 Td (Graph Learning - QA Sample) Tj 0 -28 Td /F1 12 Tf (Research question: does neighbor information help classification?) Tj 0 -22 Td (Evidence: compare the same input, baseline and evaluation metric.) Tj 0 -22 Td (Limitation: a small synthetic sample cannot establish generalization.) Tj ET';
objects.push(`<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`);
let pdf = '%PDF-1.4\n', offsets = [0];
for (const [index, object] of objects.entries()) { offsets.push(Buffer.byteLength(pdf)); pdf += `${index + 1} 0 obj\n${object}\nendobj\n`; }
const start = Buffer.byteLength(pdf);
pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map(offset => String(offset).padStart(10, '0') + ' 00000 n ').join('\n')}\ntrailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
await mkdir(new URL('../artifacts/', import.meta.url), { recursive: true });
await writeFile(new URL('../artifacts/reading-qa.pdf', import.meta.url), pdf);
console.log('Created artifacts/reading-qa.pdf for local import verification.');
