type Ingredient = {id:number; name:string; unit:string; category:string; stock:number; averageCost:number; active?:boolean};
type Product = {id:number; name:string; needsRecipe:boolean; stock:number; averageCost:number};
type Recipe = {productId:number; ingredientId:number; recipeUnit:string; qtyRequired:number};
type Prep = {id:number; name:string; unit:string; stock:number; averageCost:number; active:boolean; recipe:unknown[]; products:{productId:number; recipeUnit:string; qtyRequired:number}[]};
const positive = (value:number) => Number.isFinite(value) && value > 0;
const isOperating = (item: Ingredient) => /mikro|operasional/i.test(item.category);
const units:Record<string,[string,number]> = {gram:['w',1],kg:['w',1000],ml:['v',1],liter:['v',1000]};
export const stockUnitFactor = (recipe:string, stock:string) => {
  if(recipe===stock) return 1;
  const a=units[recipe],b=units[stock];
  return a&&b&&a[0]===b[0] ? a[1]/b[1] : null;
};
export function productCostReview(product:Product, ingredients:Ingredient[], recipes:Recipe[], preps:Prep[] | null) {
  if (!product.needsRecipe) return {hasRecipe:true, issues:positive(product.averageCost)?[]:['Biaya beli per unit belum tercatat.']};
  const inventory=new Map(ingredients.map(x=>[x.id,x]));
  const raw=recipes.filter(x=>x.productId===product.id && (!inventory.has(x.ingredientId) || !isOperating(inventory.get(x.ingredientId)!)));
  const linked=(preps??[]).flatMap(p=>p.products.filter(x=>x.productId===product.id).map(x=>({p,x})));
  const hasRecipe=raw.length+linked.length>0;
  const issues=new Set<string>();
  if(!preps) issues.add('Data prep belum bisa diperiksa.');
  if(!hasRecipe && preps) issues.add('Resep bahan atau prep belum diatur.');
  for(const line of raw){
    const i=inventory.get(line.ingredientId);
    if(!i || i.active===false) issues.add(`${i?.name??'Bahan resep'} tidak tersedia atau nonaktif.`);
    else {
      if(!positive(i.averageCost)) issues.add(`Biaya ${i.name} belum tercatat.`);
      if(stockUnitFactor(line.recipeUnit,i.unit)===null) issues.add(`Satuan resep ${i.name} perlu dicek.`);
    }
  }
  for(const {p,x} of linked){
    if(!p.active || !p.recipe.length || !positive(p.averageCost)) issues.add(`Resep atau HPP prep ${p.name} belum siap.`);
    if(stockUnitFactor(x.recipeUnit,p.unit)===null) issues.add(`Satuan prep ${p.name} perlu dicek.`);
  }
  return {hasRecipe,issues:[...issues]};
}
export function reviewSale(lines:{productId:number;quantity:number|''}[], products:Product[], ingredients:Ingredient[], recipes:Recipe[], preps:Prep[] | null) {
  const sold=new Map<number,number>();
  const required=new Map<string,{name:string; unit:string; stock:number; quantity:number}>();
  const warnings=new Set<string>();
  for(const line of lines) if(line.productId&&positive(Number(line.quantity))) sold.set(line.productId,(sold.get(line.productId)??0)+Number(line.quantity));
  const need=(key:string,name:string,unit:string,stock:number,quantity:number)=>required.set(key,{name,unit,stock,quantity:(required.get(key)?.quantity??0)+quantity});
  for(const product of products){
    const qty=sold.get(product.id); if(!qty)continue;
    const review=productCostReview(product,ingredients,recipes,preps);
    if(review.issues.length) warnings.add(`${product.name}: ${review.issues.join(' ')} HPP penjualan bisa tidak lengkap.`);
    if(!product.needsRecipe){ need('product:'+product.id,product.name,'unit',product.stock,qty); continue; }
    for(const line of recipes.filter(x=>x.productId===product.id)){
      const i=ingredients.find(x=>x.id===line.ingredientId); if(!i||isOperating(i))continue;
      const factor=stockUnitFactor(line.recipeUnit,i.unit);
      if(factor!==null) need('ingredient:'+i.id,i.name,i.unit,i.stock,line.qtyRequired*factor*qty);
    }
    for(const p of preps??[])for(const link of p.products.filter(x=>x.productId===product.id)){
      const factor=stockUnitFactor(link.recipeUnit,p.unit);
      if(factor!==null) need('prep:'+p.id,p.name,p.unit,p.stock,link.qtyRequired*factor*qty);
    }
  }
  const fmt=new Intl.NumberFormat('id-ID',{maximumFractionDigits:6});
  const shortages=[...required.values()].filter(x=>x.quantity>x.stock+1e-9).map(x=>`Stok ${x.name} kurang: tersedia ${fmt.format(x.stock)} ${x.unit}, perlu ${fmt.format(x.quantity)} ${x.unit}.`);
  return {warnings:[...warnings],shortages};
}
