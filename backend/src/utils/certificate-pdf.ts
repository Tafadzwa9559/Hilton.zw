/**
 * Zero-dependency Landscape A4 PDF 1.4 generator for Hilton.zw Course
 * Completion Certificates.
 *
 * Compatible with Cloudflare Workers (`workerd`) without native Node canvas
 * or filesystem dependencies. Produces a crisp, standards-compliant PDF with:
 * - Professional Deep Navy (#10243A), Hilton Blue (#2563EB), White (#FFFFFF),
 *   and subtle Gold (#C59B27) landscape frame (842 x 595 pt).
 * - Hilton.zw branding, prominent student full name, course title, completion
 *   statement, certificate ID, issue/completion dates, verification hint, and
 *   authorized issuing authority seal.
 */

export interface CertificatePdfInput {
  certificateCode: string;
  studentFullName: string;
  courseTitle: string;
  completedAt: string;
  issuedAt: string;
  issuingAuthority: string;
  verificationBaseUrl?: string;
}

const PAGE_W = 842; // A4 Landscape width in points
const PAGE_H = 595; // A4 Landscape height in points

function sanitizePdfText(input: string): string {
  // Replace common Unicode punctuation with clean WinAnsi/ASCII equivalents,
  // then escape PDF literal string delimiters.
  const normalized = input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return normalized
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function formatReadableDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const months = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];
  return `${months[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

/**
 * Rough average character width factor for Helvetica / Times fonts so we can
 * horizontally center single-line strings accurately without external AFM tables.
 */
function estimateTextWidth(
  text: string,
  fontSize: number,
  fontKey: 'F1' | 'F2' | 'F3' | 'F4',
): number {
  const avgFactor =
    fontKey === 'F2'
      ? 0.54
      : fontKey === 'F3'
        ? 0.51
        : fontKey === 'F4'
          ? 0.48
          : 0.50;
  let units = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if ('ilI.,:;!| '.includes(ch)) units += 0.30;
    else if ('MW@#%&'.includes(ch)) units += 0.85;
    else if (ch >= 'A' && ch <= 'Z') units += avgFactor * 1.15;
    else units += avgFactor;
  }
  return units * fontSize;
}

function drawCenteredText(
  text: string,
  y: number,
  fontKey: 'F1' | 'F2' | 'F3' | 'F4',
  fontSize: number,
  rgb: [number, number, number],
  centerX = PAGE_W / 2,
): string {
  const safe = sanitizePdfText(text);
  const width = estimateTextWidth(text, fontSize, fontKey);
  const x = Math.max(48, centerX - width / 2);
  return [
    `${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} rg`,
    'BT',
    `/${fontKey} ${fontSize} Tf`,
    `${x.toFixed(2)} ${y.toFixed(2)} Td`,
    `(${safe}) Tj`,
    'ET',
  ].join('\n');
}

function drawLeftText(
  text: string,
  x: number,
  y: number,
  fontKey: 'F1' | 'F2' | 'F3' | 'F4',
  fontSize: number,
  rgb: [number, number, number],
): string {
  const safe = sanitizePdfText(text);
  return [
    `${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} rg`,
    'BT',
    `/${fontKey} ${fontSize} Tf`,
    `${x.toFixed(2)} ${y.toFixed(2)} Td`,
    `(${safe}) Tj`,
    'ET',
  ].join('\n');
}

function drawCirclePath(cx: number, cy: number, r: number): string {
  // Cubic Bezier approximation of a circle (k = 0.55228475)
  const k = r * 0.55228475;
  return [
    `${(cx + r).toFixed(2)} ${cy.toFixed(2)} m`,
    `${(cx + r).toFixed(2)} ${(cy + k).toFixed(2)} ${(cx + k).toFixed(2)} ${(cy + r).toFixed(2)} ${cx.toFixed(2)} ${(cy + r).toFixed(2)} c`,
    `${(cx - k).toFixed(2)} ${(cy + r).toFixed(2)} ${(cx - r).toFixed(2)} ${(cy + k).toFixed(2)} ${(cx - r).toFixed(2)} ${cy.toFixed(2)} c`,
    `${(cx - r).toFixed(2)} ${(cy - k).toFixed(2)} ${(cx - k).toFixed(2)} ${(cy - r).toFixed(2)} ${cx.toFixed(2)} ${(cy - r).toFixed(2)} c`,
    `${(cx + k).toFixed(2)} ${(cy - r).toFixed(2)} ${(cx + r).toFixed(2)} ${(cy - k).toFixed(2)} ${(cx + r).toFixed(2)} ${cy.toFixed(2)} c`,
  ].join('\n');
}

export function generateCertificatePdf(input: CertificatePdfInput): Uint8Array {
  const navy: [number, number, number] = [0.063, 0.141, 0.227]; // #10243A
  const blue: [number, number, number] = [0.145, 0.388, 0.922]; // #2563EB
  const darkBlue: [number, number, number] = [0.118, 0.251, 0.686]; // #1E40AF
  const gold: [number, number, number] = [0.773, 0.608, 0.153]; // #C59B27
  const lightBlueBg: [number, number, number] = [0.937, 0.965, 1.0]; // #EFF6FF
  const slate: [number, number, number] = [0.392, 0.455, 0.545]; // #64748B
  const borderGrey: [number, number, number] = [0.886, 0.910, 0.941]; // #E2E8F0
  const white: [number, number, number] = [1, 1, 1];

  const studentName = input.studentFullName.trim() || 'Hilton.zw Graduate';
  const courseTitle = input.courseTitle.trim() || 'Forex Trading Foundations';
  const issuedDate = formatReadableDate(input.issuedAt);
  const completedDate = formatReadableDate(input.completedAt);
  const authority = input.issuingAuthority || 'Hilton.zw Forex Trading Academy';
  const verifyHost = (input.verificationBaseUrl || 'https://hilton.zw').replace(
    /\/+$/,
    '',
  );

  // Dynamically scale long names so they always fit comfortably inside the frame
  const nameFontSize =
    studentName.length > 34 ? 22 : studentName.length > 26 ? 26 : 32;
  const courseFontSize =
    courseTitle.length > 48 ? 16 : courseTitle.length > 34 ? 19 : 22;

  const ops: string[] = [];

  // Crisp white background
  ops.push('1 1 1 rg');
  ops.push(`0 0 ${PAGE_W} ${PAGE_H} re f`);

  // Subtle light-blue outer margin frame
  ops.push(
    `${lightBlueBg[0]} ${lightBlueBg[1]} ${lightBlueBg[2]} rg`,
    `16 16 ${PAGE_W - 32} ${PAGE_H - 32} re f`,
  );

  // Inner white parchment card
  ops.push('1 1 1 rg');
  ops.push(`28 28 ${PAGE_W - 56} ${PAGE_H - 56} re f`);

  // Outer Deep Navy border
  ops.push(
    `${navy[0]} ${navy[1]} ${navy[2]} RG`,
    '2.5 w',
    `28 28 ${PAGE_W - 56} ${PAGE_H - 56} re S`,
  );

  // Inner subtle Gold filigree border
  ops.push(
    `${gold[0]} ${gold[1]} ${gold[2]} RG`,
    '1.0 w',
    `38 38 ${PAGE_W - 76} ${PAGE_H - 76} re S`,
  );

  // Corner gold accent squares
  const corners = [
    [34, 34],
    [PAGE_W - 42, 34],
    [34, PAGE_H - 42],
    [PAGE_W - 42, PAGE_H - 42],
  ];
  ops.push(`${gold[0]} ${gold[1]} ${gold[2]} rg`);
  for (const [cx, cy] of corners) {
    ops.push(`${cx} ${cy} 8 8 re f`);
  }

  // Top Navy header banner inside frame
  ops.push(
    `${navy[0]} ${navy[1]} ${navy[2]} rg`,
    `38 ${PAGE_H - 122} ${PAGE_W - 76} 84 re f`,
  );

  // Blue accent stripe below header banner
  ops.push(
    `${blue[0]} ${blue[1]} ${blue[2]} rg`,
    `38 ${PAGE_H - 126} ${PAGE_W - 76} 4 re f`,
  );

  // Header brand text
  ops.push(drawCenteredText('HILTON.ZW', PAGE_H - 78, 'F2', 24, white));
  ops.push(
    drawCenteredText(
      'FOREX TRADING EDUCATION PLATFORM',
      PAGE_H - 102,
      'F1',
      10,
      [0.749, 0.859, 0.996],
    ),
  );

  // Certificate Title & Gold Rule
  ops.push(
    drawCenteredText(
      'CERTIFICATE OF COMPLETION',
      PAGE_H - 178,
      'F2',
      22,
      navy,
    ),
  );
  ops.push(
    `${gold[0]} ${gold[1]} ${gold[2]} RG`,
    '1.5 w',
    `${PAGE_W / 2 - 110} ${PAGE_H - 192} m ${PAGE_W / 2 + 110} ${PAGE_H - 192} l S`,
  );

  // Presentation lead-in
  ops.push(
    drawCenteredText(
      'THIS IS TO CERTIFY THAT',
      PAGE_H - 224,
      'F1',
      11,
      slate,
    ),
  );

  // Prominent Student Full Name
  ops.push(
    drawCenteredText(studentName, PAGE_H - 270, 'F3', nameFontSize, navy),
  );

  // Subtle gold underline below student name
  ops.push(
    `${gold[0]} ${gold[1]} ${gold[2]} RG`,
    '1.0 w',
    `${PAGE_W / 2 - 180} ${PAGE_H - 284} m ${PAGE_W / 2 + 180} ${PAGE_H - 284} l S`,
  );

  // Completion statement
  ops.push(
    drawCenteredText(
      'has successfully completed all required lessons and curriculum assessments for',
      PAGE_H - 314,
      'F1',
      12,
      slate,
    ),
  );

  // Course Title highlight box
  ops.push(
    `${lightBlueBg[0]} ${lightBlueBg[1]} ${lightBlueBg[2]} rg`,
    `${PAGE_W / 2 - 250} ${PAGE_H - 364} 500 36 re f`,
  );
  ops.push(
    `${borderGrey[0]} ${borderGrey[1]} ${borderGrey[2]} RG`,
    '0.75 w',
    `${PAGE_W / 2 - 250} ${PAGE_H - 364} 500 36 re S`,
  );
  ops.push(
    drawCenteredText(courseTitle, PAGE_H - 352, 'F2', courseFontSize, darkBlue),
  );

  ops.push(
    drawCenteredText(
      `Completed on ${completedDate}  |  Structured Forex Market Education`,
      PAGE_H - 392,
      'F4',
      11,
      slate,
    ),
  );

  // Horizontal divider before footer credentials
  ops.push(
    `${borderGrey[0]} ${borderGrey[1]} ${borderGrey[2]} RG`,
    '0.75 w',
    `72 152 ${PAGE_W - 144} 0 re S`,
  );

  // Left block: Date of Issue & Certificate ID
  ops.push(drawLeftText('DATE OF ISSUE', 76, 126, 'F2', 8.5, slate));
  ops.push(drawLeftText(issuedDate, 76, 108, 'F2', 11.5, navy));

  ops.push(drawLeftText('CERTIFICATE ID', 76, 82, 'F2', 8.5, slate));
  ops.push(drawLeftText(input.certificateCode, 76, 65, 'F2', 11.5, darkBlue));

  // Center Gold & Blue Seal
  const sealX = PAGE_W / 2;
  const sealY = 102;
  ops.push(`${gold[0]} ${gold[1]} ${gold[2]} rg`);
  ops.push(`${drawCirclePath(sealX, sealY, 34)} f`);
  ops.push(`${navy[0]} ${navy[1]} ${navy[2]} rg`);
  ops.push(`${drawCirclePath(sealX, sealY, 28)} f`);
  ops.push(`${gold[0]} ${gold[1]} ${gold[2]} RG`, '1 w');
  ops.push(`${drawCirclePath(sealX, sealY, 24)} S`);
  ops.push(drawCenteredText('VERIFIED', sealY + 5, 'F2', 7.5, white, sealX));
  ops.push(
    drawCenteredText(
      'HILTON.ZW',
      sealY - 7,
      'F2',
      7.5,
      [0.976, 0.875, 0.561],
      sealX,
    ),
  );
  ops.push(
    drawCenteredText(
      `Verify: ${verifyHost}/verify/${input.certificateCode}`,
      52,
      'F1',
      8,
      slate,
      sealX,
    ),
  );

  // Right block: Authorized Issuing Authority
  const rightX = PAGE_W - 270;
  ops.push(
    `${navy[0]} ${navy[1]} ${navy[2]} RG`,
    '0.9 w',
    `${rightX} 102 m ${PAGE_W - 76} 102 l S`,
  );
  ops.push(drawLeftText('Hilton.zw Academic Board', rightX, 110, 'F4', 12, navy));
  ops.push(
    drawLeftText('AUTHORIZED ISSUING AUTHORITY', rightX, 86, 'F2', 8.5, slate),
  );
  ops.push(drawLeftText(authority, rightX, 68, 'F2', 10, navy));

  const contentStream = ops.join('\n');
  const encoder = new TextEncoder();
  const contentBytes = encoder.encode(contentStream);

  // Assemble PDF objects with exact byte offsets for xref table
  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R /F4 7 0 R >> >> /Contents 8 0 R >>\nendobj\n`,
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold >>\nendobj\n',
    '7 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Times-Italic >>\nendobj\n',
    `8 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
  ];

  const header = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const chunks: Uint8Array[] = [encoder.encode(header)];
  let offset = chunks[0].length;
  const offsets: number[] = [0];

  for (const obj of objects) {
    offsets.push(offset);
    const bytes = encoder.encode(obj);
    chunks.push(bytes);
    offset += bytes.length;
  }

  const xrefStart = offset;
  const xrefLines = [
    `xref\n0 ${objects.length + 1}\n`,
    '0000000000 65535 f \n',
    ...offsets
      .slice(1)
      .map((off) => `${String(off).padStart(10, '0')} 00000 n \n`),
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`,
  ];
  const xrefBytes = encoder.encode(xrefLines.join(''));
  chunks.push(xrefBytes);

  const totalLength = chunks.reduce((sum, c) => sum + c.length, 0);
  const pdf = new Uint8Array(totalLength);
  let cursor = 0;
  for (const chunk of chunks) {
    pdf.set(chunk, cursor);
    cursor += chunk.length;
  }

  return pdf;
}
