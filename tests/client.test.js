import {test} from 'node:test';
import assert from 'node:assert/strict';
import {diff,overlay} from '../public/shared-state.js';
import {rank,readTerms,selectionKeyword,wordStats} from '../public/rank.js';
const empty={feeds:[{id:'ubuntu'}],terms:'Linux: 1',threshold:5,feedTerms:{},read:[]};
test('separate browser edits preserve the existing read list',()=>{
 const phone={...empty,read:['https://example.test/one']};
 const laptop={...empty,terms:'nginx: 2'};
 assert.deepEqual(overlay(phone,diff(empty,laptop)),{...laptop,read:phone.read});
 assert.deepEqual(overlay(laptop,diff(empty,phone)),{...phone,terms:laptop.terms});
});
test('removing a feed also removes its overrides',()=>{
 const start={...empty,feedTerms:{ubuntu:'PHP: 2'}};
 const end={...empty,feeds:[]};
 assert.deepEqual(overlay(start,diff(start,end)),end);
});
test('weighting, German filler and counts are unchanged',()=>{
 assert.equal(selectionKeyword('Es ist und eine'),'');
 assert.equal(selectionKeyword('und eine nginx'),'nginx');
 const terms=readTerms('Linux: 1');
 assert.equal(rank({title:'Linux Linux',description:''},terms,5).hot,false);
 assert.equal(rank({title:'Linux CVE-2026-1234 CVE-2026-1235',description:'Betroffene Versionen: 6.x'},terms,5).score,7);
 assert.deepEqual(wordStats('Und Linux linux und',terms).rows.find(x=>x.word==='Linux'),{word:'Linux',count:2,kind:'Globales Keyword'});
});
