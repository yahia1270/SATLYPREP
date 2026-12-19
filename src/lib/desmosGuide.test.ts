import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getVideoEmbedUrl,
  hasDesmosGuide,
  isSafeDesmosMediaUrl,
  resolveDesmosMediaKind,
} from './desmosGuide.ts';

test('hasDesmosGuide returns true only when text or media URL is present', () => {
  assert.equal(hasDesmosGuide({}), false);
  assert.equal(hasDesmosGuide({ desmosGuideText: '   ', desmosGuideMediaUrl: '' }), false);
  assert.equal(hasDesmosGuide({ hasDesmosGuide: true }), true);
  assert.equal(hasDesmosGuide({ desmosImageUrl: 'https://firebasestorage.googleapis.com/v0/b/satlyprep.firebasestorage.app/o/desmos.webp' }), true);
  assert.equal(hasDesmosGuide({ desmosGuideText: 'Graph y = 2x + 1.' }), true);
  assert.equal(hasDesmosGuide({ desmosGuideMediaUrl: '/api/question-bank/desmos-media/4?kind=image' }), true);
});

test('isSafeDesmosMediaUrl blocks javascript/data/protocol-relative URLs', () => {
  assert.equal(isSafeDesmosMediaUrl('/api/question-bank/desmos-media/1?kind=video'), true);
  assert.equal(isSafeDesmosMediaUrl('https://cdn.example.com/desmos.mp4'), true);
  assert.equal(isSafeDesmosMediaUrl('javascript:alert(1)'), false);
  assert.equal(isSafeDesmosMediaUrl('data:text/html,<script>'), false);
  assert.equal(isSafeDesmosMediaUrl('//evil.example.com/x.png'), false);
});

test('resolves uploaded, direct, and embedded video/image media kinds accurately', () => {
  assert.equal(resolveDesmosMediaKind('/api/question-bank/desmos-media/5?kind=video'), 'video');
  assert.equal(resolveDesmosMediaKind('/api/question-bank/desmos-media/5?kind=image'), 'image');
  assert.equal(resolveDesmosMediaKind('https://example.com/solve.mp4'), 'video');
  assert.equal(resolveDesmosMediaKind('https://example.com/solve.png'), 'image');
  assert.equal(
    getVideoEmbedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'
  );
  assert.equal(
    getVideoEmbedUrl('https://youtu.be/dQw4w9WgXcQ'),
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'
  );
  assert.equal(
    getVideoEmbedUrl('https://vimeo.com/123456789'),
    'https://player.vimeo.com/video/123456789'
  );
});

test('names the embed host for the click-to-play notice', async () => {
  const { getVideoEmbedProvider } = await import('./desmosGuide.ts');
  assert.equal(getVideoEmbedProvider(getVideoEmbedUrl('https://youtu.be/dQw4w9WgXcQ')), 'YouTube');
  assert.equal(getVideoEmbedProvider(getVideoEmbedUrl('https://vimeo.com/123456789')), 'Vimeo');
  assert.equal(
    getVideoEmbedProvider(getVideoEmbedUrl('https://www.loom.com/share/0123456789abcdef0123456789abcdef')),
    'Loom'
  );
  assert.equal(getVideoEmbedProvider('https://evil.example.com/embed/x'), null);
  assert.equal(getVideoEmbedProvider(null), null);
});

test('adds autoplay only after the click, keeping the embed host', async () => {
  const { withEmbedAutoplay } = await import('./desmosGuide.ts');
  const url = withEmbedAutoplay('https://player.vimeo.com/video/123456789');
  assert.equal(new URL(url).hostname, 'player.vimeo.com');
  assert.equal(new URL(url).searchParams.get('autoplay'), '1');
});
