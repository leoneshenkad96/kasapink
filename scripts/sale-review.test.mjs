import assert from 'node:assert/strict';
import test from 'node:test';
import {productCostReview, reviewSale, stockUnitFactor} from '../artifacts/erp-rumahan-emak/src/lib/sale-review.ts';

const flour={id:1,name:'Tepung uji',unit:'kg',category:'Bahan Pokok',stock:0.15,averageCost:20000,active:true};
const item={id:1,name:'Roti uji',stock:0,averageCost:0,needsRecipe:true};
const other={...item,id:2,name:'Roti lain'};
const raw={productId:1,ingredientId:1,qtyRequired:100,recipeUnit:'gram'};
const prep={id:1,name:'Adonan uji',active:true,stock:0.1,unit:'kg',averageCost:15000,recipe:[{}],products:[{productId:1,qtyRequired:50,recipeUnit:'gram'}]};

test('preflight sums multiple rows and products, converting grams to stock kg',()=>{
  const check=reviewSale([{productId:1,quantity:1},{productId:1,quantity:1},{productId:2,quantity:1}],[item,other],[flour],[raw,{...raw,productId:2}],[prep]);
  assert.deepEqual(check.shortages,['Stok Tepung uji kurang: tersedia 0,15 kg, perlu 0,3 kg.']);
  assert.deepEqual(check.warnings,[]);
  assert.equal(stockUnitFactor('ml','liter'),0.001);
  assert.equal(stockUnitFactor('ikat','gram'),null);
});
test('unpriced goods, incomplete recipes and invalid prep cannot show a reliable margin',()=>{
  assert.match(productCostReview({...item,needsRecipe:false},[],[],[]).issues.join(' '),/Biaya beli/);
  assert.match(productCostReview(item,[{...flour,averageCost:0}],[raw],[]).issues.join(' '),/Biaya Tepung/);
  assert.match(productCostReview(item,[],[],[]).issues.join(' '),/belum diatur/);
  assert.match(productCostReview(item,[],[],null).issues.join(' '),/belum bisa diperiksa/);
  assert.match(productCostReview(item,[],[],[{...prep,recipe:[]}]).issues.join(' '),/belum siap/);
  assert.deepEqual(productCostReview(item,[],[],[prep]),{hasRecipe:true,issues:[]});
});
test('prep-only recipe is included in availability and operating supplies are excluded',()=>{
  const c=reviewSale([{productId:1,quantity:3}],[item],[{...flour,category:'Operasional'}],[raw],[prep]);
  assert.deepEqual(c.shortages,['Stok Adonan uji kurang: tersedia 0,1 kg, perlu 0,15 kg.']);
  assert.deepEqual(c.warnings,[]);
});
