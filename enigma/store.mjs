import {get, put} from '@vercel/blob';

export function privateStore() {
  const path = key => 'cipher-v2/' + key + '.json';
  return {
    async read(key) {
      const result = await get(path(key), {access:'private', useCache:false});
      if (!result) return null;
      return {value:await new Response(result.stream).json(), version:result.blob.etag};
    },
    async write(key, value, version) {
      try {
        await put(path(key), JSON.stringify(value), {access:'private', addRandomSuffix:false,
          contentType:'application/json', ...(version ? {ifMatch:version} : {allowOverwrite:false})});
        return true;
      } catch (error) {
        if (/precondition|already exists|condition.*failed/i.test(error.name+' '+error.message)) return false;
        throw error;
      }
    }
  };
}

export function sqliteStore(db) {
  db.exec('CREATE TABLE IF NOT EXISTS cipher_records (k TEXT PRIMARY KEY, v TEXT, version INTEGER NOT NULL)');
  return {
    async read(k) {const row=db.prepare('SELECT v, version FROM cipher_records WHERE k=?').get(k);
      return row ? {value:JSON.parse(row.v),version:row.version} : null;},
    async write(k,v,version) {const json=JSON.stringify(v);
      return Boolean(version ? db.prepare('UPDATE cipher_records SET v=?,version=version+1 WHERE k=? AND version=?').run(json,k,version).changes :
        db.prepare('INSERT OR IGNORE INTO cipher_records VALUES(?,?,1)').run(k,json).changes);}
  };
}
