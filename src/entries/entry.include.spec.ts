import { toEntryResponse } from './entry.include';

const media = (over: any = {}) => ({
  id: 'm1',
  url: 'https://cdn.example.com/m1.jpg',
  storageKey: 'internal/bucket/path/m1.jpg',
  mime: 'image/jpeg',
  size: 1234,
  width: 800,
  height: 600,
  alt: 'A photo',
  createdAt: new Date(),
  ...over,
});

const entry = (over: any = {}) => ({
  id: 'e1',
  type: 'PROJECT',
  title: 'T',
  slug: 't',
  summary: null,
  body: null,
  status: 'DELIVERED',
  published: true,
  year: null,
  publishedAt: new Date(),
  createdAt: new Date(),
  updatedAt: new Date(),
  tags: [],
  images: [
    { entryId: 'e1', mediaId: 'm1', order: 0, media: media() },
  ],
  ...over,
});

describe('toEntryResponse', () => {
  it('shapes gallery media to a safe subset, excluding storageKey', () => {
    const res = toEntryResponse(entry() as any);
    expect(res.gallery[0].media).toEqual({
      id: 'm1',
      url: 'https://cdn.example.com/m1.jpg',
      alt: 'A photo',
      mime: 'image/jpeg',
      width: 800,
      height: 600,
    });
    expect(res.gallery[0].media).not.toHaveProperty('storageKey');
  });

  it('shapes cover media to a safe subset, excluding storageKey', () => {
    const res = toEntryResponse(entry() as any);
    expect(res.cover).toEqual({
      id: 'm1',
      url: 'https://cdn.example.com/m1.jpg',
      alt: 'A photo',
      mime: 'image/jpeg',
      width: 800,
      height: 600,
    });
    expect(res.cover).not.toHaveProperty('storageKey');
  });

  it('cover is null when there is no order-0 image', () => {
    const res = toEntryResponse(entry({ images: [] }) as any);
    expect(res.cover).toBeNull();
  });
});
