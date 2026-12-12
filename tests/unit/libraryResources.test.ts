import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isLibraryLink,
  isLibraryUpload,
  libraryFileFormat,
  libraryVideoEmbed,
} from '../../shared/libraryResources';

test('library files are limited to known formats and a flat upload path', () => {
  assert.equal(libraryFileFormat('test.PPTX'), 'DOCUMENT');
  assert.equal(libraryFileFormat('test.PDF'), 'PDF');
  assert.equal(isLibraryUpload('/uploads/library/abc-23.png'), true);
  for (const path of [
    '/uploads/library/../library/file.pdf',
    '/uploads/library/file.svg',
    '/uploads/library/file.pdf?preview',
    '/uploads/library/%2e.txt',
    '//uploads/library/file.pdf',
  ])
    assert.equal(isLibraryUpload(path), false);
});

test('resource links require web addresses and trusted video host names for previews', () => {
  assert.equal(isLibraryLink('https://example.org/guide.pdf?a=1#title'), true);
  for (const link of [
    '/uploads/library/new.pdf',
    'javascript:example()',
    'data:text/html,test',
    'https://user:pass@example.org',
    'https:///missing.host',
    '//example.org',
    'https://bad\\example.org',
    '',
  ])
    assert.equal(isLibraryLink(link), false);
  assert.equal(
    libraryVideoEmbed('https://youtu.be/0123456789A?list=abc'),
    'https://www.youtube-nocookie.com/embed/0123456789A',
  );
  assert.equal(
    libraryVideoEmbed('https://www.youtube.com/watch?v=0123456789A'),
    'https://www.youtube-nocookie.com/embed/0123456789A',
  );
  assert.equal(libraryVideoEmbed('https://vimeo.com/67890'), 'https://player.vimeo.com/video/67890');
  assert.equal(libraryVideoEmbed('https://youtube.com.example.org/watch?v=0123456789A'), null);
  assert.equal(libraryVideoEmbed('https://example.org/file.pdf'), null);
});
