/* Isolated example with real ERP route handlers and a fresh in-memory DB. */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile,readdir,mkdir,writeFile } from 'node:fs/promises';
import { Module } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { PGlite } from '@electric-sql/pglite';
import express from 'express';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const show=process.argv.includes('--serve');
const out=process.env.ERP_DEMO_OUTPUT;
const pg=new PGlite();
await pg.waitReady;
globalThis.__kasapinkDemoPg=pg;
process.env.JWT_SECRET=randomBytes(32).toString('hex');
process.env.ADMIN_BOOTSTRAP_TOKEN=randomBytes(24).toString('hex');
process.env.NODE_ENV='test';
const password=randomBytes(16).toString('hex');
const app=express();

let server;
try {
  const apply=async file=>{
    const sql=(await readFile(file,'utf8')).replace(/^.*?\/\*\r?\n/s,'').replace(/\r?\n\*\/\s*$/s,'\n');
    await pg.exec(sql.replaceAll('--> statement-breakpoint',''));
  };
  await apply(path.join(root,'lib/db/drizzle/0000_pink_deathstrike.sql'));
  const migrations=path.join(root,'lib/db/migrations');
  for(const file of (await readdir(migrations)).filter(x=>x.endsWith('.sql')).sort())await apply(path.join(migrations,file));
  const compiled=await build({
    stdin:{contents:`export {default as api} from './artifacts/api-server/src/app.ts';`,resolveDir:root,loader:'ts'},
    bundle:true,platform:'node',format:'cjs',write:false,
    plugins:[{name:'in-memory-db',setup(b){
      b.onResolve({filter:/^@workspace\/db$/},()=>({path:'memory',namespace:'demo'}));
      b.onLoad({filter:/.*/,namespace:'demo'},()=>({contents:`import {drizzle} from 'drizzle-orm/pglite'; export * from './lib/db/src/schema/index.ts'; const pg=globalThis.__kasapinkDemoPg; export const db=drizzle(pg); export const pool={query:(text,params)=>pg.query(text,params)};`,resolveDir:root,loader:'ts'}));
    }}],
  });
  const filename=path.join(root,'kasapink-demo-memory.cjs');
  const mod=new Module(filename);
  mod.filename=filename; mod.paths=Module._nodeModulePaths(root); mod._compile(compiled.outputFiles[0].text,filename);
  app.use((req,res,next)=>{
    // Browser preview can read seeded data; writes require a private in-process token.
    if(show && demoToken && req.path.startsWith('/api/') && !['GET','HEAD'].includes(req.method)) return res.status(403).json({error:'Preview demo hanya bisa dibaca.'});
    if(show && demoToken && req.path.startsWith('/api/') && !req.headers.authorization && ['GET','HEAD'].includes(req.method)) req.headers.authorization='Bearer '+demoToken;
    next();
  });
  let demoToken, actorToken;
  app.use(mod.exports.api);
  const staticPath=path.join(root,'artifacts/erp-rumahan-emak/dist/public');
  if(show){
    const html=(await readFile(path.join(staticPath,'index.html'),'utf8')).replace('</head>', '<script>localStorage.setItem("kasapink_last_activity", String(Date.now()));</script></head>');
    app.use(express.static(staticPath,{index:false}));
    app.get(/.*/,(_req,res)=>res.type('html').send(html));
  }
  server=await new Promise(resolve=>{const x=app.listen(show?4191:0,'127.0.0.1',()=>resolve(x));});
  const base='http://127.0.0.1:'+server.address().port;
  const call=async(route,{method='GET',body,token=actorToken,expected=200,as='json'}={})=>{
    const response=await fetch(base+'/api'+route,{method,headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body)});
    if(response.status!==expected)throw new Error(`${method} ${route}: expected ${expected}, got ${response.status}: ${await response.text()}`);
    return as==='buffer'?Buffer.from(await response.arrayBuffer()):await response.json();
  };
  const post=(route,body,expected=201)=>call(route,{method:'POST',body,expected});
  const put=(route,body)=>call(route,{method:'PUT',body});
  await post('/setup/admin',{username:'admin-demo',password,bootstrapToken:process.env.ADMIN_BOOTSTRAP_TOKEN});
  const login=await post('/login',{username:'admin-demo',password},200);
  actorToken=login.token;
  assert.ok(actorToken);
  await post('/users',{username:'review-demo',password,role:'testing'});
  const tester=await post('/login',{username:'review-demo',password},200);
  assert.ok(tester.token);
  assert.ok((await call('/erp/state',{token:tester.token})).ingredients);
  await call('/erp/expenses',{token:tester.token,method:'POST',body:{},expected:403});

  const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const stock=(name,category,unit,minStock)=>post('/erp/ingredients',{name,category,stockType:'Makanan',unit,stock:0,minStock,openingUnitCost:0});
  const ayam=await stock('Ayam Fillet Demo','Protein','kg',0.1);
  const wortel=await stock('Wortel Demo','Sayuran','kg',0.05);
  const kulit=await stock('Kulit Pangsit Demo','Bahan Pokok','lembar',5);
  const prep=await post('/erp/preparations',{name:'Isian Ayam Demo',unit:'kg',yieldQty:0.24});
  const menu=await post('/erp/products',{name:'Pangsit Ayam Demo',sellingPrice:5000,businessType:'Makanan',needsRecipe:true});
  await put(`/erp/preparations/${prep.id}/recipe`,{items:[{ingredientId:ayam.id,qtyRequired:200,recipeUnit:'gram'},{ingredientId:wortel.id,qtyRequired:50,recipeUnit:'gram'}]});
  await put(`/erp/products/${menu.id}/recipe`,{items:[{ingredientId:kulit.id,qtyRequired:1,recipeUnit:'lembar'}]});
  await put(`/erp/products/${menu.id}/preparations`,{items:[{preparationId:prep.id,qtyRequired:24,recipeUnit:'gram'}]});
  const purchase=await post('/erp/purchases',{date,supplierType:'Pasar',items:[{ingredientId:ayam.id,quantity:0.5,totalCost:30000},{ingredientId:wortel.id,quantity:0.25,totalCost:5000},{ingredientId:kulit.id,quantity:20,totalCost:5000}]});
  const batch=await post(`/erp/preparations/${prep.id}/batches`,{date,targetQty:0.24,actualQty:0.24});
  const sale=await post('/erp/sales',{date,items:[{productId:menu.id,quantity:4}]});
  const waste=await post('/erp/waste',{date,itemType:'ingredient',itemId:kulit.id,quantity:1,reason:'Kulit sobek (simulasi)'});
  const expense=await post('/erp/expenses',{date,category:'Gas',description:'Alokasi demo',amount:2000,businessType:'Makanan'});
  await post('/erp/stock-counts',{date,items:[{ingredientId:kulit.id,countedStock:14}]},200);
  const range=`startDate=${date}&endDate=${date}`;
  const finance=await call('/erp/finance?'+range);
  const fnb=await call('/erp/fnb-report?'+range);
  const state=await call('/erp/state');
  const preps=await call('/erp/preparations');
  const audit=await call('/erp/audit-log');
  assert.equal(purchase.totalCost,40000);
  assert.equal(batch.totalCost,13000);
  assert.deepEqual(sale.warnings,[]);
  assert.equal(sale.totalRevenue,20000);
  assert.equal(sale.totalCostOfGoodsSold,6200);
  assert.equal(finance.grossProfit,13800);
  assert.equal(waste.totalCost,250);
  assert.equal(expense.amount,2000);
  assert.equal(fnb.netProfit,11550);
  assert.equal(state.ingredients.find(i=>i.id===kulit.id).stock,14);
  assert.equal(preps[0].stock,0.144);
  assert.ok(audit.pagination.total>=10);

  const csv=await call('/erp/report-export?type=finance&format=csv&'+range,{as:'buffer'});
  const xlsx=await call('/erp/report-export?type=finance&format=xlsx&'+range,{as:'buffer'});
  const pdf=await call('/erp/report-export?type=finance&format=pdf&'+range,{as:'buffer'});
  assert.ok(csv.toString().includes('20000'));
  assert.equal(xlsx.subarray(0,2).toString(),'PK');
  assert.equal(pdf.subarray(0,4).toString(),'%PDF');
  const backup=await call('/erp/export');
  assert.ok(Object.keys(backup).length>0);
  // Launch safeguards: rejected mutations cannot change stock/cost or recipe versions.
  const countBeforeRejection=(await call('/erp/fnb-report?'+range)).wasteCount;
  const assertStock=async(ingredient,expected)=>{
    assert.equal((await call('/erp/state')).ingredients.find(i=>i.id===ingredient.id).stock,expected);
  };
  const tooMuch=await post('/erp/waste',{date,itemType:'ingredient',itemId:kulit.id,quantity:16,reason:'Tes jumlah berlebih'},409);
  assert.match(tooMuch.error,/melebihi stok/);
  await assertStock(kulit,14);
  const tooMuchPrep=await post('/erp/waste',{date,itemType:'preparation',itemId:prep.id,quantity:0.145,reason:'Tes jumlah prep berlebih'},409);
  assert.match(tooMuchPrep.error,/melebihi stok/);
  assert.equal((await call('/erp/preparations'))[0].stock,0.144);
  assert.equal((await call('/erp/fnb-report?'+range)).wasteCount,countBeforeRejection);

  const attemptArchive=(item,expected)=>call('/erp/ingredients/'+item.id,{method:'DELETE',expected});
  const balance=await attemptArchive(kulit,409);
  assert.match(balance.error,/masih punya saldo/);
  const linked=await stock('Bahan Terikat Demo','Bahan Pokok','gram',0);
  await put(`/erp/products/${menu.id}/recipe`,{items:[{ingredientId:kulit.id,qtyRequired:1,recipeUnit:'lembar'},{ingredientId:linked.id,qtyRequired:1,recipeUnit:'gram'}]});
  const linkedError=await attemptArchive(linked,409);
  assert.match(linkedError.error,/masih dipakai/);
  assert.ok((await call('/erp/state')).recipes.some(x=>x.ingredientId===linked.id));
  await put(`/erp/products/${menu.id}/recipe`,{items:[{ingredientId:kulit.id,qtyRequired:1,recipeUnit:'lembar'}]});
  const linkedPrep=await stock('Bahan Prep Terikat Demo','Bahan Pokok','gram',0);
  const dummyPrep=await post('/erp/preparations',{name:'Prep Terikat Demo',unit:'gram',yieldQty:1});
  await put(`/erp/preparations/${dummyPrep.id}/recipe`,{items:[{ingredientId:linkedPrep.id,qtyRequired:1,recipeUnit:'gram'}]});
  assert.match((await attemptArchive(linkedPrep,409)).error,/masih dipakai/);
  await put(`/erp/preparations/${dummyPrep.id}/recipe`,{items:[]});
  assert.equal((await attemptArchive(linkedPrep,200)).archived,true);

  assert.equal((await attemptArchive(linked,200)).archived,true);
  const inactive=await post('/erp/waste',{date,itemType:'ingredient',itemId:linked.id,quantity:1,reason:'Tes bahan nonaktif'},404);
  assert.match(inactive.error,/aktif tidak ditemukan/);
  const beforeHandling=await call('/erp/report-export?type=stock&format=csv',{as:'buffer'});
  assert.ok(!beforeHandling.toString().includes('Bahan Terikat Demo'));
  await pg.query('UPDATE erp_ingredients SET stock=7,average_cost=100 WHERE id=$1',[linked.id]); // Fixture for legacy archived anomalies only.
  const stockExport=await call('/erp/report-export?type=stock&format=csv',{as:'buffer'});
  assert.match(stockExport.toString(),/Bahan Terikat Demo[^\n]*NONAKTIF/);
  assert.ok(!(await call('/erp/ingredients?stockType=Makanan')).items.some(x=>x.id===linked.id));
  if(out)await writeFile(path.join(out,'Laporan-Stok-Demo.csv'),stockExport).catch(async()=>{await mkdir(out,{recursive:true});await writeFile(path.join(out,'Laporan-Stok-Demo.csv'),stockExport);});
  console.log('LAUNCH_SAFEGUARDS_VERIFIED');

  const summary={date,menu:menu.name,purchase:purchase.totalCost,batchCost:batch.totalCost,unitsSold:4,revenue:sale.totalRevenue,cogs:sale.totalCostOfGoodsSold,gross:finance.grossProfit,waste:waste.totalCost,expense:expense.amount,net:fnb.netProfit,wrapsLeft:14,prepLeftGrams:144,auditEntries:audit.pagination.total,financeExports:['csv','xlsx','pdf'],backup:true,testerCanWrite:false};
  console.log('DEMO_VERIFIED '+JSON.stringify(summary));

  if(!show){
    // Check sale corrections and cost gates in the same isolated workspace only.
    const readStock=async id=>(await call('/erp/state')).products.find(p=>p.id===id).stock;
    const patch=(url,body,expected=200)=>call(url,{method:'PATCH',body,expected});
    const remove=(id,expected=200)=>call('/erp/sales/'+id,{method:'DELETE',expected});
    const record=(product,quantity=1,expected=201)=>post('/erp/sales',{date,items:[{productId:product.id,quantity}]},expected);
    const product=(data)=>post('/erp/products',{businessType:'Makanan',sellingPrice:10000,...data});
    const adjust=(id,expectedStock,countedStock,expected=200)=>post(`/erp/products/${id}/stock-adjustments`,{expectedStock,countedStock,reason:'opname'},expected);
    const mode=await product({name:'Produk Riwayat Demo',needsRecipe:true});
    await put(`/erp/products/${mode.id}/recipe`,{items:[{ingredientId:kulit.id,qtyRequired:1,recipeUnit:'lembar'}]});
    const prior=await record(mode,2);
    const historical=(await pg.query('SELECT costing_snapshot FROM erp_sales_details WHERE sales_id=$1',[prior.id])).rows[0];
    const historicalCost=JSON.parse(historical.costing_snapshot);
    delete historicalCost.productMode; historicalCost.version=2; // Simulate the prior deployed format.
    await pg.query('UPDATE erp_sales_details SET costing_snapshot=$1 WHERE sales_id=$2',[JSON.stringify(historicalCost),prior.id]);
    await patch('/erp/products/'+mode.id,{needsRecipe:false,averageCost:2000});
    await adjust(mode.id,0,10);
    await remove(prior.id);
    assert.equal(await readStock(mode.id),10,'old recipe sale must not invent finished items');
    await assertStock(kulit,14);

    const direct=await record(mode,2);
    assert.equal(await readStock(mode.id),8);
    await patch('/erp/products/'+mode.id,{name:'Nama Form Lama Demo',stock:10},409);
    await patch('/erp/products/'+mode.id,{name:'Nama Saja Demo'});
    assert.equal(await readStock(mode.id),8,'metadata edit must not change stock');
    const staleAdjust=await adjust(mode.id,10,9,409);
    assert.match(staleAdjust.error,/Stok berubah/);
    await remove(direct.id);
    assert.equal(await readStock(mode.id),10,'direct sale restores only actual finished units');
    await adjust(mode.id,10,9);
    assert.equal(await readStock(mode.id),9);
    await patch('/erp/products/'+mode.id,{needsRecipe:true},409);
    const auditAdjustment=await call('/erp/audit-log');
    assert.ok(auditAdjustment.items.some(line=>line.path?.endsWith('/stock-adjustments')&&line.reason==='opname'&&String(line.afterData).includes('quantityDelta')));

    const ambiguous=await record(mode,1);
    await pg.query('UPDATE erp_sales_details SET costing_snapshot=NULL WHERE sales_id=$1',[ambiguous.id]);
    assert.match((await remove(ambiguous.id,409)).error,/tidak bisa dipastikan/);
    assert.equal(await readStock(mode.id),8);

    const empty=await product({name:'Resep Kosong Demo',needsRecipe:true});
    assert.match((await record(empty,1,409)).error,/belum diatur/);
    const costless=await product({name:'Belum Ada Biaya Demo',needsRecipe:false,stock:3,averageCost:0});
    assert.match((await record(costless,1,409)).error,/HPP.*belum siap/);
    assert.equal(await readStock(costless.id),3);
    const partial=await product({name:'Resep HPP Parsial Demo',needsRecipe:true});
    const missing=await post('/erp/ingredients',{name:'Bahan Belum HPP Demo',stockType:'Makanan',category:'Sayuran',unit:'gram',stock:10,minStock:0,openingUnitCost:0});
    await put(`/erp/products/${partial.id}/recipe`,{items:[{ingredientId:kulit.id,qtyRequired:1,recipeUnit:'lembar'},{ingredientId:missing.id,qtyRequired:1,recipeUnit:'gram'}]});
    assert.match((await record(partial,1,409)).error,/HPP.*belum siap/);
    await assertStock(missing,10); await assertStock(kulit,14);
    const flagged=await call('/erp/finance?'+range);
    assert.equal(flagged.unverifiedCostLines,1);
    assert.equal(flagged.days[0].unverifiedCostLines,1);
    const flaggedFnb=await call('/erp/fnb-report?'+range);
    assert.equal(flaggedFnb.unverifiedCostLines,1);
    const flaggedCsv=await call('/erp/report-export?type=finance&format=csv&'+range,{as:'buffer'});
    assert.match(flaggedCsv.toString(),/Belum valid/);
    console.log('SALE_INTEGRITY_VERIFIED');
  }
  if(out){await mkdir(out,{recursive:true});await Promise.all([writeFile(path.join(out,'Laporan-Demo.csv'),csv),writeFile(path.join(out,'Laporan-Demo.xlsx'),xlsx),writeFile(path.join(out,'Laporan-Demo.pdf'),pdf),writeFile(path.join(out,'Hasil-Demo.json'),JSON.stringify(summary,null,2))]);}
  if(show){
    demoToken=actorToken;
    console.log('DEMO_READ_ONLY '+base);
    await new Promise(resolve=>{process.once('SIGTERM',resolve);process.once('SIGINT',resolve);});
  }
} finally {
  if(server)await new Promise(resolve=>server.close(resolve));
  await pg.close();
}
