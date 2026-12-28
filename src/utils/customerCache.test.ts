import { describe, it, expect } from 'vitest';
import { mergeCustomerCache } from './customerCache';

const c = (id: string, name = id) => ({ id, name });

describe('mergeCustomerCache', () => {
  it('membuang pelanggan yang sudah dihapus di server dan tidak ada di antrean', () => {
    const merged = mergeCustomerCache([c('a')], [c('a'), c('dihapus')], []);
    expect(merged.map((x) => x.id)).toEqual(['a']);
  });

  it('mempertahankan pelanggan baru yang CREATE_CUSTOMER-nya masih di antrean', () => {
    const merged = mergeCustomerCache([c('a')], [c('a'), c('baru')], ['baru']);
    expect(merged.map((x) => x.id)).toEqual(['a', 'baru']);
  });

  it('kunci antrean selain CREATE (mis. DELETE_CUSTOMER:<id>:<uuid>) tidak membuat pelanggan dipertahankan', () => {
    const merged = mergeCustomerCache([], [c('x')], ['DELETE_CUSTOMER:x:123', 'UPDATE_CUSTOMER:x:456']);
    expect(merged).toEqual([]);
  });

  it('data server menang atas data cache untuk id yang sama', () => {
    const merged = mergeCustomerCache([c('a', 'server')], [c('a', 'lokal')], ['a']);
    expect(merged).toEqual([c('a', 'server')]);
  });
});
