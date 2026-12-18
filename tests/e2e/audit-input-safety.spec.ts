import { test, expect, type Page } from '@playwright/test';

const item = {id:1,name:'Contoh Roti',sellingPrice:12000,businessType:'Makanan',needsRecipe:false,stock:0,averageCost:0};
const ingredient = {id:1,name:'Tepung Contoh',category:'Bahan Pokok',stockType:'Makanan',unit:'kg',stock:0,minStock:1,lastPrice:0,averageCost:0,active:true};
const prep = {id:1,name:'Adonan Contoh',unit:'kg',yieldQty:1,stock:0,averageCost:0,active:true,recipe:[],products:[],batches:[]};

async function fixture(page: Page, role: 'admin' | 'user', priced = false) {
  const currentItem = {...item, averageCost:priced ? 4000 : 0};
  await page.addInitScript(() => localStorage.setItem('kasapink_last_activity', String(Date.now())));
  let salePosts = 0, purchasePosts = 0;
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    const write = route.request().method() === 'POST';
    let body: unknown = {};
    if (path === '/api/me') body = {user:{id:1,username:'demo',role}};
    else if (path === '/api/setup/status') body = {needsAdmin:false};
    else if (path === '/api/healthz') body = {status:'OK'};
    else if (path === '/api/erp/state') body = {dataStatus:'ready',ingredients:[ingredient,{...ingredient,id:2,name:'Arsip',active:false}],products:[currentItem],recipes:[],recentPurchases:[],recentSales:[],today:{date:'2026-12-18',revenue:0,purchases:0,grossProfit:0,costOfGoodsSold:0},lowStockCount:2};
    else if (path === '/api/erp/preparations') body = [prep];
    else if (path === '/api/erp/products') body = {items:[currentItem],pagination:{total:1}};
    else if (path === '/api/erp/sales') {
      if(write) { salePosts++;body={totalRevenue:12000,warnings:['Stok contoh kurang.']}; }
      else body={items:[],pagination:{total:0}};
    } else if(path === '/api/erp/purchases' && write) {purchasePosts++;body={totalCost:0};}
    await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
  });
  return {sales:()=>salePosts,purchases:()=>purchasePosts};
}

test('dashboard ignores inactive stock and product does not advertise a 100% margin', async ({page})=>{
  await fixture(page,'admin');
  await page.goto('/');
  await expect(page.locator('.metric-card').filter({hasText:'LOW STOCK'}).locator('strong')).toHaveText('1');
  await page.goto('/produk/makanan');
  await expect(page.getByText('HPP belum siap')).toBeVisible();
  await expect(page.getByText(/100\.0%/)).toHaveCount(0);
  if(process.env.ERP_PREVIEW_DIR) await page.screenshot({path:process.env.ERP_PREVIEW_DIR+'/ERP-Preview-HPP.png',fullPage:true});
});

for(const role of ['admin','user'] as const)test(`${role} gets a stock warning before saving`,async({page})=>{
  const calls=await fixture(page,role,true);
  await page.goto('/penjualan');
  await expect(page.getByRole('combobox',{name:'Produk',exact:true})).toHaveValue('');
  await page.getByRole('combobox',{name:'Produk',exact:true}).selectOption('1');
  await page.getByRole('spinbutton',{name:'Jumlah',exact:true}).fill('1');
  await expect(page.getByText(/Stok Contoh Roti kurang/)).toBeVisible();
  const save=page.getByRole('button',{name:'Simpan penjualan'});
  if(role==='user') {
    await expect(save).toBeDisabled();
    expect(calls.sales()).toBe(0);
    return;
  }
  if(process.env.ERP_PREVIEW_DIR) await page.screenshot({path:process.env.ERP_PREVIEW_DIR+'/ERP-Preview-Penjualan.png',fullPage:true});
  page.once('dialog',d=>d.dismiss());
  await save.click();
  expect(calls.sales()).toBe(0);
  page.once('dialog',d=>d.accept());
  await save.click();
  await expect(page.getByText(/berhasil dicatat/)).toBeVisible();
  expect(calls.sales()).toBe(1);
});

test('purchase requires intentional ingredient selection and zero-cost confirmation; prep has recipe gate',async({page})=>{
  const calls=await fixture(page,'admin');
  await page.goto('/belanja');
  const input=page.getByRole('combobox',{name:'Bahan',exact:true});
  await expect(input).toHaveValue('');
  await input.selectOption('1');
  await page.getByRole('spinbutton',{name:/^Total biaya/}).fill('0');
  page.once('dialog',d=>d.dismiss());
  await page.getByRole('button',{name:'Simpan belanja'}).click();
  expect(calls.purchases()).toBe(0);
  page.once('dialog',d=>d.accept());
  await page.getByRole('button',{name:'Simpan belanja'}).click();
  await expect(page.getByText(/berhasil dicatat/)).toBeVisible();
  expect(calls.purchases()).toBe(1);
  await page.goto('/prep');
  await page.getByRole('button',{name:'Kelola Adonan Contoh'}).click();
  await expect(page.getByText('Belum tercatat')).toBeVisible();
  await page.getByRole('tab',{name:'Tambah stok'}).click();
  await page.getByRole('spinbutton',{name:'Hasil jadi'}).fill('1');
  await expect(page.getByRole('button',{name:'Catat produksi'})).toBeDisabled();
  await expect(page.getByText(/Isi dan simpan resep di tab Resep/)).toBeVisible();
});

test('F&B waste and expense dates remain independent of the report filter', async ({page})=>{
  await fixture(page,'admin');
  const expenseBodies: unknown[]=[];
  const wasteBodies: unknown[]=[];
  const ingredientState={...ingredient,stock:4};
  await page.route('**/api/erp/state',route=>route.fulfill({json:{dataStatus:'ready',ingredients:[ingredientState],products:[item],recipes:[],recentPurchases:[],recentSales:[],today:{date:'2026-12-18',revenue:0,purchases:0,grossProfit:0,costOfGoodsSold:0},lowStockCount:0}}));
  await page.route('**/api/erp/fnb-report?*', route=>route.fulfill({json:{menus:[],recipeUsageVariance:[],stockOpnameVariance:[],netProfit:0}}));
  let finishExpense:()=>void=()=>{};
  const releaseExpense=new Promise<void>(resolve=>{finishExpense=resolve;});
  await page.route('**/api/erp/expenses', async route=>{
    expenseBodies.push(route.request().postDataJSON());
    await releaseExpense;
    await route.fulfill({status:201,json:{}});
  });
  await page.route('**/api/erp/waste',async route=>{
    wasteBodies.push(route.request().postDataJSON());
    await route.fulfill({status:201,json:{}});
  });
  await page.goto('/kontrol-fnb');
  await page.getByLabel('Dari',{exact:true}).fill('2026-10-01');
  await page.getByLabel('Sampai',{exact:true}).fill('2026-10-02');
  await page.getByLabel('Tanggal waste',{exact:true}).fill('2026-10-05');
  await page.getByRole('combobox',{name:'Item waste',exact:true}).selectOption('1');
  await page.getByRole('spinbutton',{name:'Jumlah',exact:true}).fill('5');
  await expect(page.getByText('Jumlah waste melebihi stok yang tersedia.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Catat waste'})).toBeDisabled();
  expect(wasteBodies).toHaveLength(0);
  await page.getByRole('spinbutton',{name:'Jumlah',exact:true}).fill('4');
  await page.getByRole('button',{name:'Catat waste'}).click();
  await expect(page.getByText(/Waste dicatat untuk/)).toBeVisible();
  expect(wasteBodies).toEqual([{date:'2026-10-05',itemType:'ingredient',itemId:1,quantity:4,reason:'Basi / rusak'}]);

  await page.getByLabel('Tanggal pengeluaran',{exact:true}).fill('2026-10-06');
  await page.getByRole('textbox',{name:'Keterangan',exact:true}).fill('Gas demo');
  await page.getByRole('spinbutton',{name:'Nominal',exact:true}).fill('1500');
  await page.getByRole('button',{name:'Simpan pengeluaran'}).click();
  await expect(page.getByRole('button',{name:'Menyimpan…'})).toBeDisabled();
  await expect.poll(()=>expenseBodies).toEqual([{date:'2026-10-06',category:'Gas',description:'Gas demo',amount:1500,businessType:'Makanan'}]);
  finishExpense();
  await expect(page.getByText(/Pengeluaran dicatat untuk/)).toBeVisible();
  await expect(page.getByLabel('Sampai',{exact:true})).toHaveValue('2026-10-02');
  if(process.env.ERP_PREVIEW_DIR) {
    await page.locator('.fnb-action-grid').screenshot({path:process.env.ERP_PREVIEW_DIR+'/Tanggal-Waste-dan-Pengeluaran.jpg',type:'jpeg',quality:91});
  }
});


test('invalid HPP blocks even admin before submitting',async({page})=>{
  const calls=await fixture(page,'admin');
  await page.goto('/penjualan');
  await page.getByRole('combobox',{name:'Produk',exact:true}).selectOption('1');
  await page.getByRole('spinbutton',{name:'Jumlah',exact:true}).fill('1');
  await expect(page.getByText('Lengkapi HPP sebelum menyimpan',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Simpan penjualan'})).toBeDisabled();
  expect(calls.sales()).toBe(0);
});

test('editing a name never posts stock; stock adjustment is conditional and visibly separate',async({page})=>{
  await fixture(page,'admin',true);
  let sentEdit:unknown;
  let sentAdjustment:unknown;
  await page.route('**/api/erp/products/1',async route=>{
    sentEdit=route.request().postDataJSON();
    await route.fulfill({json:{...item,name:'Nama baru contoh',averageCost:4000}});
  });
  await page.route('**/api/erp/products/1/stock-adjustments',async route=>{
    sentAdjustment=route.request().postDataJSON();
    await route.fulfill({status:409,json:{error:'Stok berubah sejak form dibuka. Tutup dan buka ulang koreksi.'}});
  });
  await page.goto('/produk/makanan');
  await page.getByRole('button',{name:'Ubah Contoh Roti',exact:true}).click();
  await page.getByRole('textbox',{name:'Nama produk',exact:true}).fill('Nama baru contoh');
  await page.getByRole('button',{name:'Simpan produk',exact:true}).click();
  await expect.poll(()=>sentEdit).toEqual({name:'Nama baru contoh'});
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button',{name:'Koreksi stok Contoh Roti',exact:true}).click();
  await page.getByLabel('Stok fisik terbaru',{exact:true}).fill('2');
  await page.getByRole('combobox',{name:/Alasan koreksi/}).selectOption('opname');
  await page.getByRole('button',{name:'Simpan koreksi stok',exact:true}).click();
  await expect(page.getByText(/Stok berubah sejak form dibuka/)).toBeVisible();
  expect(sentAdjustment).toEqual({expectedStock:0,countedStock:2,reason:'opname'});
});

test('finance does not present historical incomplete cost as valid profit',async({page})=>{
  await fixture(page,'admin');
  await page.route('**/api/erp/finance?*', route=>route.fulfill({json:{startDate:'2026-12-01',endDate:'2026-12-18',revenue:10000,costOfGoodsSold:0,purchases:0,grossProfit:10000,unverifiedCostLines:1,days:[{date:'2026-12-18',revenue:10000,costOfGoodsSold:0,purchases:0,grossProfit:10000,unverifiedCostLines:1}]}}));
  await page.goto('/laporan');
  await expect(page.getByText('Laba belum terverifikasi',{exact:true})).toBeVisible();
  await expect(page.locator('.report-total.highlight').getByText('Belum valid',{exact:true})).toBeVisible();
  await expect(page.getByRole('cell',{name:'Belum valid',exact:true})).toBeVisible();
});
