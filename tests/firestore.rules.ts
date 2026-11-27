import { readFile } from 'node:fs/promises';
import { beforeAll, afterAll, beforeEach, describe, it } from 'vitest';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, updateDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-vaultbridge',
    firestore: { host: '127.0.0.1', port: 8080, rules: await readFile('firestore.rules', 'utf8') },
  });
});
afterAll(async () => {
  await env?.cleanup();
});
beforeEach(async () => {
  await env.clearFirestore();
});
const metadata = () => ({
  docTitle: 'Sanitized document audit',
  riskScore: 72,
  inferenceSource: 'LOCAL_RULE_FALLBACK',
  piiRedactedCount: 12,
  sanitizedSummary: 'Sanitized audit completed: 4 findings. Content retained on device.',
  createdAt: serverTimestamp(),
});
const own = () => doc(env.authenticatedContext('alice').firestore(), 'users/alice/audits/audit1');
describe('sanitized history access rules', () => {
  it('allows the owner to create, read and delete sanitized metadata', async () => {
    await assertSucceeds(setDoc(own(), metadata()));
    await assertSucceeds(getDoc(own()));
    await assertSucceeds(deleteDoc(own()));
  });
  it('denies unauthenticated writes', async () => {
    await assertFails(
      setDoc(
        doc(env.unauthenticatedContext().firestore(), 'users/alice/audits/audit1'),
        metadata(),
      ),
    );
  });
  it('denies cross-user reads and writes', async () => {
    await setDoc(own(), metadata());
    const other = doc(env.authenticatedContext('bob').firestore(), 'users/alice/audits/audit1');
    await assertFails(getDoc(other));
    await assertFails(setDoc(other, metadata()));
  });
  it('rejects raw document fields', async () => {
    await assertFails(setDoc(own(), { ...metadata(), rawDocument: 'Contact: Elena Hartmann' }));
  });
  it('rejects raw document titles', async () => {
    await assertFails(setDoc(own(), { ...metadata(), docTitle: 'Elena Hartmann contract' }));
  });
  it('rejects raw PII or model prose in summary', async () => {
    await assertFails(
      setDoc(own(), { ...metadata(), sanitizedSummary: 'Send to elena@example.test' }),
    );
  });
  it('rejects invalid source and score types', async () => {
    await assertFails(setDoc(own(), { ...metadata(), inferenceSource: 'MOCK_FIREBASE' }));
    await assertFails(setDoc(own(), { ...metadata(), riskScore: '72' }));
    await assertFails(setDoc(own(), { ...metadata(), riskScore: 101 }));
  });
  it('rejects a forged timestamp and updates', async () => {
    await assertFails(setDoc(own(), { ...metadata(), createdAt: new Date(0) }));
    await setDoc(own(), metadata());
    await assertFails(updateDoc(own(), { riskScore: 0 }));
  });
});
