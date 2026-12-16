import {test} from 'node:test';
import assert from 'node:assert/strict';
import {duplicateGroups} from '../src/lib/admin/duplicate-groups.ts';
const id='11111111-1111-1111-1111-111111111111';
const a={id,path:id+'/attachments/a.pdf',etag:'one',bytes:12,mime:'application/pdf',modified:'2024-01-01'};
const b={...a,id:'b',path:id+'/attachments/b.pdf',modified:'2024-01-02'};
test('stable original for the same owner across listing orders',()=>{
  assert.deepEqual(duplicateGroups([b,a]),[[a,b]]);
});
test('never group other accounts, new uploads, unknown paths or mismatched metadata',()=>{
 for(const patch of [{path:b.path.replace('1','2')},{modified:new Date().toISOString()},{path:id+'/other/b.pdf'},{etag:''},{bytes:99},{mime:'text/plain'}]){
   assert.deepEqual(duplicateGroups([a,{...b,...patch}]),[]);
 }
});
