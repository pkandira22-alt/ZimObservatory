import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Document, Packer, Paragraph, TextRun } from 'docx';
import ExcelJS from 'exceljs';
import {
  STUDIO_MODES,
  verifyFirebaseOwnerIdToken,
  extractDocxTextFromBuffer,
  extractExcelTextFromBuffer,
  prepareStudioAttachment,
} from '../src/lib/owner-research-studio.js';

function createTestKeyPair() {
  return crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
}

function signTestJwt(payload, privateKey, kid = 'test-kid-1') {
  const b64u = (obj) =>
    Buffer.from(JSON.stringify(obj), 'utf8')
      .toString('base64')
      .replace(/=/g, '')
      .replace(/\+/g, '-')
      .replace(/\//g, '_');
  const headerPart = b64u({ alg: 'RS256', typ: 'JWT', kid });
  const payloadPart = b64u(payload);
  const sig = crypto
    .sign('RSA-SHA256', Buffer.from(`${headerPart}.${payloadPart}`, 'utf8'), privateKey)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${headerPart}.${payloadPart}.${sig}`;
}

test('verifyFirebaseOwnerIdToken accepts valid owner RS256 token and blocks non-owners (403) and invalid/expired tokens (401)', async () => {
  const { publicKey, privateKey } = createTestKeyPair();
  const certsOverride = { 'test-kid-1': publicKey };
  const nowSec = Math.floor(Date.now() / 1000);
  const projectId = 'burnished-nucleus-wsmzh';

  // 1. Valid owner token succeeds
  const validToken = signTestJwt(
    {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'owner-uid-123',
      email: 'pkandira22@gmail.com',
      email_verified: true,
      name: 'Privilege Kandira',
      iat: nowSec - 30,
      exp: nowSec + 3600,
    },
    privateKey
  );
  const verified = await verifyFirebaseOwnerIdToken({
    idToken: validToken,
    projectId,
    certsOverride,
    nowSec,
  });
  assert.equal(verified.email, 'pkandira22@gmail.com');
  assert.equal(verified.uid, 'owner-uid-123');

  // 2. Different Google account is strictly rejected with 403
  const strangerToken = signTestJwt(
    {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'stranger-uid-999',
      email: 'stranger@example.com',
      email_verified: true,
      iat: nowSec - 30,
      exp: nowSec + 3600,
    },
    privateKey
  );
  await assert.rejects(
    () => verifyFirebaseOwnerIdToken({ idToken: strangerToken, projectId, certsOverride, nowSec }),
    (err) => err.status === 403 && /restricted strictly to the KUVHURA owner/i.test(err.message)
  );

  // 3. Expired token rejected with 401
  const expiredToken = signTestJwt(
    {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'owner-uid-123',
      email: 'pkandira22@gmail.com',
      email_verified: true,
      iat: nowSec - 7200,
      exp: nowSec - 10,
    },
    privateKey
  );
  await assert.rejects(
    () => verifyFirebaseOwnerIdToken({ idToken: expiredToken, projectId, certsOverride, nowSec }),
    (err) => err.status === 401
  );

  // 4. Tampered signature rejected with 401
  const tampered = `${validToken.slice(0, -4)}AAAA`;
  await assert.rejects(
    () => verifyFirebaseOwnerIdToken({ idToken: tampered, projectId, certsOverride, nowSec }),
    (err) => err.status === 401
  );

  // 5. Missing token rejected with 401
  await assert.rejects(
    () => verifyFirebaseOwnerIdToken({ idToken: '', projectId, certsOverride, nowSec }),
    (err) => err.status === 401
  );
});

test('prepareStudioAttachment extracts real Word (.docx), Excel (.xlsx), text, and inline PNG screenshots while rejecting unsafe extensions', async () => {
  assert.ok(STUDIO_MODES.debate && STUDIO_MODES.steelman_rebut && STUDIO_MODES.nuance_audit);

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kuvhura-studio-test-'));
  try {
    // 1. Real .docx document
    const doc = new Document({
      sections: [{
        children: [
          new Paragraph({ children: [new TextRun('Academic Paper: Fiscal Devolution in Zimbabwe')] }),
          new Paragraph({ children: [new TextRun('Empirical thesis testing Pillar IV ministry bottlenecks.')] }),
        ],
      }],
    });
    const docxBuf = await Packer.toBuffer(doc);
    const extractedDocx = extractDocxTextFromBuffer(docxBuf);
    assert.match(extractedDocx, /Fiscal Devolution in Zimbabwe/);
    assert.match(extractedDocx, /Pillar IV ministry bottlenecks/);

    const docxPath = path.join(tmpDir, 'paper.docx');
    await fs.writeFile(docxPath, docxBuf);
    const docxPrep = await prepareStudioAttachment({
      filePath: docxPath,
      originalName: 'paper.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      size: docxBuf.length,
    });
    assert.equal(docxPrep.kind, 'text');
    assert.match(docxPrep.extractedText, /Fiscal Devolution in Zimbabwe/);

    // 2. Real .xlsx workbook
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Provinces');
    ws.addRow(['Province', 'IEFR', 'RSR']);
    ws.addRow(['Harare', 0.72, 0.41]);
    const xlsxBuf = Buffer.from(await wb.xlsx.writeBuffer());
    const extractedXlsx = await extractExcelTextFromBuffer(xlsxBuf);
    assert.match(extractedXlsx, /Sheet: Provinces/);
    assert.match(extractedXlsx, /Harare \| 0\.72 \| 0\.41/);

    // 3. Inline PNG screenshot (e.g. X post screenshot)
    const pngPath = path.join(tmpDir, 'x-post.png');
    const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    await fs.writeFile(pngPath, fakePng);
    const pngPrep = await prepareStudioAttachment({
      filePath: pngPath,
      originalName: 'x-post.png',
      mimeType: 'image/png',
      size: fakePng.length,
    });
    assert.equal(pngPrep.kind, 'inline_binary');
    assert.equal(pngPrep.mimeType, 'image/png');
    assert.ok(pngPrep.base64Data.length > 0);

    // 4. Unsupported extension rejected cleanly
    const exePath = path.join(tmpDir, 'payload.exe');
    await fs.writeFile(exePath, Buffer.from('MZ'));
    await assert.rejects(
      () => prepareStudioAttachment({ filePath: exePath, originalName: 'payload.exe', size: 2 }),
      (err) => err.status === 400 && /Unsupported file type/i.test(err.message)
    );
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
