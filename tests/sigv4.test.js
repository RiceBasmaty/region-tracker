// The upload signer against AWS's published Signature V4 test vector ("get-vanilla").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sign, sha256Hex, uriEncode, amzDate } from '../scripts/lib/sigv4.mjs';

test('SigV4: AWS get-vanilla test vector', () => {
  const { signature, headers } = sign({
    method: 'GET', host: 'example.amazonaws.com', path: '/', payloadHash: sha256Hex(''),
    region: 'us-east-1', service: 'service', payloadHashHeader: false,
    accessKeyId: 'AKIDEXAMPLE', secretAccessKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY',
    date: new Date('2015-08-30T12:36:00Z'),
  });
  assert.equal(signature, '5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31');
  assert.match(headers.authorization, /^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE\/20150830\/us-east-1\/service\/aws4_request, SignedHeaders=host;x-amz-date, /);
});

test('SigV4: encoding and dates', () => {
  assert.equal(uriEncode('search/é a+b.json', true), 'search/%C3%A9%20a%2Bb.json');
  assert.equal(uriEncode('a/b'), 'a%2Fb');
  assert.equal(amzDate(new Date('2026-12-05T21:00:00.123Z')), '20261205T210000Z');
});
