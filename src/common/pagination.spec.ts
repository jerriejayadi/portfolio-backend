import { paginate } from './pagination';

describe('paginate', () => {
  it('defaults to page 1 limit 20', () => {
    expect(paginate({})).toEqual({ page: 1, limit: 20, skip: 0, take: 20 });
  });
  it('computes skip and clamps limit to 100', () => {
    expect(paginate({ page: 3, limit: 500 })).toEqual({
      page: 3,
      limit: 100,
      skip: 200,
      take: 100,
    });
  });
  it('floors invalid page/limit to sane defaults', () => {
    expect(paginate({ page: 0, limit: 0 })).toEqual({
      page: 1,
      limit: 20,
      skip: 0,
      take: 20,
    });
    expect(paginate({ page: NaN, limit: NaN })).toEqual({
      page: 1,
      limit: 20,
      skip: 0,
      take: 20,
    });
  });
});
