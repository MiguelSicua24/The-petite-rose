import { useState, useEffect, useMemo } from 'react';
import productImages from 'virtual:product-images';

/* ============ CONSTANTS (no magic numbers or strings) ============ */
const CATEGORIES=Object.freeze({RAMOS:'Bouquets',CAJAS:'Flower Boxes',PLANTAS:'Plants',CAFE:'Coffee Gifts'});
const ALL_CATEGORIES='All';
const STORAGE_KEYS=Object.freeze({PRODUCTS:'thepetiterose.products.v1'});
const ROUTES=Object.freeze({CATALOG:'shop',INVENTORY:'inventory'});
const WHATSAPP_NUMBER='573000000000'; // ← replace with the shop's real number
const MAX_IMAGE_SIDE_PX=640;
const IMAGE_QUALITY=0.75;
const MAX_IMAGE_BYTES=5*1024*1024;
const localImage=(filename)=>{
  if(import.meta.env.MODE!=='share')return `${import.meta.env.BASE_URL}images/${filename}`;
  const image=productImages[filename];
  if(!image)throw new Error(`Missing local product image: ${filename}`);
  return image;
};
const ICON_PATHS=Object.freeze({search:'M21 21l-4.3-4.3M10.5 18a7.5 7.5 0 110-15 7.5 7.5 0 010 15z',bag:'M6 7h12l1 13H5L6 7zM9 7a3 3 0 016 0',plus:'M12 5v14M5 12h14',minus:'M5 12h14',trash:'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',edit:'M4 20h4L19 9l-4-4L4 16v4z',close:'M6 6l12 12M18 6L6 18',layers:'M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5',image:'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 9h.01',send:'M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z',copy:'M9 9h11v11H9zM5 15V5h10'});

/* ============ LAYER 1 · MODEL (pure domain, no React or DB) ============ */
const copFormat=new Intl.NumberFormat('es-CO',{style:'currency',currency:'COP',maximumFractionDigits:0});
const CurrencyFormatter=Object.freeze({format:(value)=>copFormat.format(value)});
const normalizeText=(t)=>String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');

class FloralProductModel{
  constructor({id,name,category,price,stock,description='',imageUrl=''}){
    this.id=id;this.name=String(name||'').trim();this.category=category;
    this.price=Number(price);this.stock=Number(stock);
    this.description=String(description||'').trim();this.imageUrl=String(imageUrl||'').trim();
  }
  validate(){
    const errors={};
    if(this.name.length<3)errors.name='Name must be at least 3 characters.';
    if(!Object.values(CATEGORIES).includes(this.category))errors.category='Choose a category.';
    if(!Number.isFinite(this.price)||this.price<=0)errors.price='Enter a price greater than zero.';
    if(!Number.isInteger(this.stock)||this.stock<0)errors.stock='Stock must be a whole number, 0 or more.';
    if(this.description.length<10)errors.description='Tell us a bit more (at least 10 characters).';
    return errors;
  }
  isValid(){return Object.keys(this.validate()).length===0}
  isAvailable(){return this.stock>0}
  canAddMore(quantityInCart){return this.stock>quantityInCart}
  matches(query){const q=normalizeText(query.trim());return !q||normalizeText(`${this.name} ${this.description} ${this.category}`).includes(q)}
  toPersistenceDTO(){const {id,name,category,price,stock,description,imageUrl}=this;return {id,name,category,price,stock,description,imageUrl}}
  static fromDTO(dto){return new FloralProductModel(dto)}
}

const CartModel=Object.freeze({
  changeQuantity:(lines,productId,delta)=>{
    const found=lines.find(l=>l.productId===productId);
    if(!found)return delta>0?[...lines,{productId,quantity:delta}]:lines;
    return lines.map(l=>l.productId===productId?{...l,quantity:l.quantity+delta}:l).filter(l=>l.quantity>0);
  },
  removeLine:(lines,productId)=>lines.filter(l=>l.productId!==productId),
  synchronize:(lines,products)=>lines.flatMap(({productId,quantity})=>{
    const product=products.find(p=>p.id===productId);
    if(!product||!product.isAvailable())return [];
    return [{product,quantity:Math.min(quantity,product.stock)}];
  }),
  calculateSummary:(items)=>({
    units:items.reduce((sum,i)=>sum+i.quantity,0),
    total:items.reduce((sum,i)=>sum+i.quantity*i.product.price,0)
  }),
  buildOrderMessage:(items,dedication,summary)=>{
    const lines=items.map(i=>`• ${i.quantity} × ${i.product.name} — ${CurrencyFormatter.format(i.quantity*i.product.price)}`);
    const card=dedication.trim()?['',`💌 Card message: “${dedication.trim()}”`]:[];
    return ['🌸 *Order · The Petite Rose*','',...lines,'',`Total: *${CurrencyFormatter.format(summary.total)}*`,...card,'','Thank you for choosing The Petite Rose — elegance in every detail!'].join('\n');
  }
});

/* ============ LAYER 2 · REPOSITORY (CRUD + reactive localStorage) ============ */
const SEED_PRODUCTS=[
  {id:'seed-astromelias',name:'Savanna Alstroemeria Bouquet',category:CATEGORIES.RAMOS,price:58000,stock:12,description:'Fresh alstroemerias from the Bogotá savanna in soft tones, hand-wrapped in artisan paper.',imageUrl:localImage('astromelias.jpg')},
  {id:'seed-orquideas-cafe',name:'Orchid & Single-Origin Coffee Box',category:CATEGORIES.CAFE,price:115000,stock:6,description:'A delicate orchid beside single-origin Colombian coffee, in a box made to pamper.',imageUrl:localImage('orquideas-cafe.jpg')},
  {id:'seed-girasoles',name:'Sunflowers & Kraft Paper Gift',category:CATEGORIES.RAMOS,price:65000,stock:9,description:'Cheerful sunflowers with a rustic kraft-paper finish. Pure sunshine to give.',imageUrl:localImage('girasoles.jpg')},
  {id:'seed-silvestre',name:'Wildflower Bouquet “The Blooming Balcony”',category:CATEGORIES.RAMOS,price:74000,stock:8,description:'A wild mix of flowers and foliage, like a balcony in full bloom.',imageUrl:localImage('silvestre.jpg')},
  {id:'seed-anturio',name:'Red Anthurium in Ceramic Pot',category:CATEGORIES.PLANTAS,price:68000,stock:10,description:'Red anthurium in a ceramic pot, easy to care for and long-lasting.',imageUrl:localImage('anturio.jpg')},
  {id:'seed-cofre-primavera',name:'Sweet Spring Chest & Truffles',category:CATEGORIES.CAJAS,price:96000,stock:5,description:'A chest with seasonal flowers and chocolate truffles. A little gift to sweeten the day.',imageUrl:localImage('cofre-primavera.jpg')}
];

class FloralProductRepository{
  constructor(storage){this._storage=storage;this._listeners=new Set();this._cache=null}
  _load(){
    if(this._cache)return this._cache;
    try{const raw=this._storage.getItem(STORAGE_KEYS.PRODUCTS);this._cache=raw?JSON.parse(raw):[]}catch{this._cache=[]}
    return this._cache;
  }
  _persist(dtos){
    this._cache=dtos;
    try{this._storage.setItem(STORAGE_KEYS.PRODUCTS,JSON.stringify(dtos))}catch{/* quota full: kept in memory */}
    this._listeners.forEach(l=>l(this.readAll()));
  }
  readAll(){return this._load().map(FloralProductModel.fromDTO)}
  seedIfEmpty(){
    if(!this._storage.getItem(STORAGE_KEYS.PRODUCTS)&&this._load().length===0){
      this._persist(SEED_PRODUCTS);
      return;
    }
    const current=this._load();
    const withLocalImages=current.map(dto=>{
      const seed=SEED_PRODUCTS.find(product=>product.id===dto.id);
      return seed&&(!dto.imageUrl||dto.imageUrl.startsWith('/images/'))?{...dto,imageUrl:seed.imageUrl}:dto;
    });
    if(current.some((dto,index)=>dto.imageUrl!==withLocalImages[index].imageUrl)){
      this._persist(withLocalImages);
    }
  }
  subscribe(listener){this._listeners.add(listener);listener(this.readAll());return()=>this._listeners.delete(listener)}
  create(model){this._persist([...this._load(),model.toPersistenceDTO()])}
  update(model){this._persist(this._load().map(d=>d.id===model.id?model.toPersistenceDTO():d))}
  delete(id){this._persist(this._load().filter(d=>d.id!==id))}
  decrementStockAfterOrder(items){
    const bought=new Map(items.map(i=>[i.product.id,i.quantity]));
    this._persist(this._load().map(d=>bought.has(d.id)?{...d,stock:Math.max(0,d.stock-bought.get(d.id))}:d));
  }
}

const ImageProcessor=Object.freeze({
  toDataUrl:(file)=>new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onerror=reject;
    reader.onload=()=>{
      const img=new Image();
      img.onerror=reject;
      img.onload=()=>{
        const scale=Math.min(1,MAX_IMAGE_SIDE_PX/Math.max(img.width,img.height));
        const canvas=document.createElement('canvas');
        canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);
        canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
        resolve(canvas.toDataURL('image/jpeg',IMAGE_QUALITY));
      };
      img.src=reader.result;
    };
    reader.readAsDataURL(file);
  })
});

/* ============ LAYER 3 · CONTROLLERS (custom hooks) ============ */
const createProductId=()=>`p-${Date.now().toString(36)}${Math.random().toString(36).slice(2,6)}`;

function useRoute(){
  const read=()=>window.location.hash.replace('#','')===ROUTES.INVENTORY?ROUTES.INVENTORY:ROUTES.CATALOG;
  const [route,setRoute]=useState(read);
  useEffect(()=>{const on=()=>{setRoute(read());window.scrollTo({top:0})};window.addEventListener('hashchange',on);return()=>window.removeEventListener('hashchange',on)},[]);
  return route;
}

function useProductController(repository){
  const [products,setProducts]=useState([]);
  const [query,setQuery]=useState('');
  const [category,setCategory]=useState(ALL_CATEGORIES);
  useEffect(()=>{repository.seedIfEmpty();return repository.subscribe(setProducts)},[repository]);
  const visibleProducts=useMemo(()=>products.filter(p=>(category===ALL_CATEGORIES||p.category===category)&&p.matches(query)),[products,query,category]);
  const saveProduct=(model,isEditing)=>isEditing?repository.update(model):repository.create(model);
  const deleteProduct=(id)=>repository.delete(id);
  return {products,visibleProducts,query,setQuery,category,setCategory,saveProduct,deleteProduct};
}

const EMPTY_DRAFT=Object.freeze({id:'',name:'',category:CATEGORIES.RAMOS,price:'',stock:'',description:'',imageUrl:''});
function useProductFormController(onSave){
  const [draft,setDraft]=useState(EMPTY_DRAFT);
  const [errors,setErrors]=useState({});
  const [isUploading,setIsUploading]=useState(false);
  const isEditing=Boolean(draft.id);
  const changeField=(field,value)=>setDraft(d=>({...d,[field]:value}));
  const reset=()=>{setDraft(EMPTY_DRAFT);setErrors({});setIsUploading(false)};
  const startEditing=(product)=>{setDraft({...product.toPersistenceDTO(),price:String(product.price),stock:String(product.stock)});setErrors({});window.scrollTo({top:0,behavior:'smooth'})};
  const pickImage=async(file)=>{
    if(!file)return;
    if(!file.type.startsWith('image/')){
      setErrors(e=>({...e,imageUrl:'Choose an image file.'}));
      return;
    }
    if(file.size>MAX_IMAGE_BYTES){
      setErrors(e=>({...e,imageUrl:'The image must be smaller than 5 MB.'}));
      return;
    }
    setIsUploading(true);
    setErrors(e=>({...e,imageUrl:''}));
    try{changeField('imageUrl',await ImageProcessor.toDataUrl(file))}
    catch{setErrors(e=>({...e,imageUrl:'We couldn’t read that image, please try another one.'}))}
    finally{setIsUploading(false)}
  };
  const submit=()=>{
    const model=new FloralProductModel({...draft,id:draft.id||createProductId()});
    const found=model.validate();setErrors(found);
    if(Object.keys(found).length>0)return;
    onSave(model,isEditing);reset();
  };
  return {draft,errors,isEditing,isUploading,changeField,startEditing,pickImage,submit,reset};
}

function useCartController(products,repository){
  const [lines,setLines]=useState([]);
  const [dedication,setDedication]=useState('');
  const [isOpen,setIsOpen]=useState(false);
  const [lastOrder,setLastOrder]=useState(null);
  const synchronizedItems=useMemo(()=>CartModel.synchronize(lines,products),[lines,products]);
  const summary=useMemo(()=>CartModel.calculateSummary(synchronizedItems),[synchronizedItems]);
  const quantityOf=(id)=>synchronizedItems.find(i=>i.product.id===id)?.quantity||0;
  const increase=(id)=>setLines(l=>CartModel.changeQuantity(l,id,1));
  const decrease=(id)=>setLines(l=>CartModel.changeQuantity(l,id,-1));
  const remove=(id)=>setLines(l=>CartModel.removeLine(l,id));
  const confirmOrder=()=>{
    if(synchronizedItems.length===0)return;
    const message=CartModel.buildOrderMessage(synchronizedItems,dedication,summary);
    repository.decrementStockAfterOrder(synchronizedItems);
    setLastOrder({message,url:`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`});
    setLines([]);setDedication('');
  };
  const close=()=>{setIsOpen(false);setLastOrder(null)};
  return {synchronizedItems,summary,quantityOf,increase,decrease,remove,dedication,setDedication,isOpen,open:()=>setIsOpen(true),close,confirmOrder,lastOrder};
}

/* ============ LAYER 4 · VIEWS (declarative UI, props and events only) ============ */
const Icon=({name,size=20})=><svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICON_PATHS[name]}/></svg>;

const RoseMark=({size=52})=>(
  <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
    <circle cx="50" cy="50" r="47" fill="none" stroke="#B76E5B" strokeWidth="1.5"/><circle cx="50" cy="50" r="43" fill="#FBE3E1" stroke="#B76E5B" strokeWidth=".8"/>
    <path d="M50 78c0-10-2-16-4-20M50 70c6-8 14-10 20-9-3 7-11 11-20 9zM50 66c-6-7-13-9-19-8 3 6 10 10 19 8z" fill="#A87D63"/>
    <circle cx="50" cy="42" r="19" fill="#E9A9B1"/><path d="M36 44c2 10 10 15 14 15s12-5 14-15c-6 3-10 2-14-2-4 4-8 5-14 2z" fill="#F4C4C9"/><circle cx="50" cy="40" r="9" fill="#D98892"/><circle cx="50" cy="40" r="4.5" fill="#C9737F"/>
  </svg>
);

const ImageSlot=({src,alt,label='Your photo goes here',className=''})=>src
  ?<img src={src} alt={alt} className={`w-full h-full object-cover ${className}`} loading="lazy"/>
  :<div className={`w-full h-full flex flex-col items-center justify-center gap-2 text-oro bg-gradient-to-br from-petalo to-crema border border-dashed border-rosa ${className}`}>
    <svg width="54" height="54" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="42" r="22" fill="#E9A9B1" opacity=".7"/><circle cx="50" cy="42" r="11" fill="#C9737F" opacity=".8"/><path d="M50 64v26M50 78c8-8 16-9 22-7-4 8-12 11-22 7z" stroke="#A87D63" strokeWidth="3" fill="#A87D63" strokeLinecap="round"/></svg>
    <span className="text-xs font-semibold tracking-wide px-3 text-center">{label}</span>
  </div>;

const NavbarView=({route,cartUnits,onOpenCart,onOpenArchitecture})=>(
  <header className="sticky z-30 bg-crema/90 backdrop-blur border-b border-rosa/40" style={{top:'env(safe-area-inset-top, 0px)'}}>
    <div className="max-w-6xl mx-auto px-4 py-3 flex items-center gap-3">
      <a href={`#${ROUTES.CATALOG}`} className="flex items-center gap-2 mr-auto"><RoseMark/><div className="leading-tight"><p className="font-serif text-2xl md:text-3xl font-bold text-cafe">The Petite Rose</p><p className="hidden sm:block text-[11px] tracking-[.2em] uppercase text-oro">Colombian floral studio</p></div></a>
      {[[ROUTES.CATALOG,'Shop'],[ROUTES.INVENTORY,'Inventory']].map(([r,label])=>
        <a key={r} href={`#${r}`} className={`px-3 py-1.5 rounded-full text-sm font-semibold transition ${route===r?'bg-cafe text-crema':'text-cafe hover:bg-petalo'}`}>{label}</a>)}
      <button onClick={onOpenArchitecture} className="md:hidden text-oro" aria-label="MVC and Clean Code"><Icon name="layers"/></button>
      <button onClick={onOpenCart} className="relative p-2 rounded-full bg-rosa/30 text-cafe hover:bg-rosa/50" aria-label="Open basket">
        <Icon name="bag"/>{cartUnits>0&&<span className="absolute -top-1 -right-1 bg-rosaoscuro text-white text-[11px] font-bold rounded-full w-5 h-5 flex items-center justify-center">{cartUnits}</span>}
      </button>
    </div>
  </header>
);

const HeroBannerView=({showcase})=>(
  <section className="max-w-6xl mx-auto px-4 pt-8 pb-6 grid md:grid-cols-2 gap-8 items-center">
    <div>
      <p className="text-xs tracking-[.3em] uppercase text-oro mb-3">Elegance in every detail</p>
      <h1 className="font-serif text-5xl md:text-6xl font-bold text-cafe leading-[1.05]">Elegance in Every Detail</h1>
      <p className="mt-4 text-tinta/80 max-w-md">Bouquets, flower boxes, little plants and coffee gifts, handcrafted in our studio. Choose, write your card message and order via WhatsApp.</p>
      <a href="#shop-list" className="inline-block mt-6 px-6 py-3 rounded-full bg-rosaoscuro text-white font-bold shadow hover:bg-cafe transition">Shop the collection</a>
    </div>
    <div className="grid grid-cols-3 grid-rows-2 gap-3 h-72 md:h-96">
      {[0,1,2].map(i=>(
        <div key={i} className={`rounded-[2rem] overflow-hidden ring-gold ${i===0?'row-span-2':''} ${i===2?'rounded-tr-[4rem]':''}`}>
          <ImageSlot src={showcase[i]?.imageUrl} alt={showcase[i]?.name||''} label="Space for a featured photo"/>
        </div>))}
      <div className="rounded-[2rem] bg-petalo flex items-center justify-center p-3 text-center font-serif italic text-cafe text-lg col-span-1">Made with love</div>
    </div>
  </section>
);

const CatalogFilterBarView=({query,onQueryChange,category,onCategoryChange})=>(
  <div id="shop-list" className="max-w-6xl mx-auto px-4 py-4 space-y-3">
    <label className="flex items-center gap-2 bg-white rounded-full border border-rosa/50 px-4 py-2.5 focus-within:border-rosaoscuro">
      <Icon name="search" size={18}/><input value={query} onChange={e=>onQueryChange(e.target.value)} placeholder="Search a bouquet, a plant, a gift…" className="flex-1 bg-transparent outline-none text-sm"/>
    </label>
    <div className="flex gap-2 overflow-x-auto pb-1">
      {[ALL_CATEGORIES,...Object.values(CATEGORIES)].map(c=>
        <button key={c} onClick={()=>onCategoryChange(c)} className={`shrink-0 px-4 py-1.5 rounded-full text-sm font-semibold border transition ${category===c?'bg-cafe text-crema border-cafe':'border-rosa text-cafe hover:bg-petalo'}`}>{c}</button>)}
    </div>
  </div>
);

const ProductCardView=({product,quantityInCart,onAdd})=>{
  const canAdd=product.canAddMore(quantityInCart);
  const label=!product.isAvailable()?'Sold out':canAdd?'Add to basket':'Basket limit reached';
  return(
    <article className="bg-white rounded-3xl overflow-hidden border border-rosa/30 shadow-sm hover:shadow-md transition flex flex-col">
      <div className="aspect-[4/5] relative"><ImageSlot src={product.imageUrl} alt={product.name} label="Upload the photo from Inventory"/>
        <span className="absolute top-3 left-3 bg-crema/95 text-oro text-[11px] font-bold px-2.5 py-1 rounded-full">{product.category}</span></div>
      <div className="p-4 flex flex-col gap-2 flex-1">
        <h3 className="font-serif text-xl font-bold text-cafe leading-snug">{product.name}</h3>
        <p className="text-sm text-tinta/75 flex-1">{product.description}</p>
        <div className="flex items-end justify-between"><p className="text-lg font-bold text-rosaoscuro">{CurrencyFormatter.format(product.price)}</p>
          <p className={`text-xs font-semibold ${product.stock<=3?'text-rosaoscuro':'text-hoja'}`}>{product.isAvailable()?`${product.stock} available`:'Out of stock'}</p></div>
        <button disabled={!canAdd} onClick={()=>onAdd(product.id)} className="mt-1 py-2.5 rounded-full font-bold text-sm bg-cafe text-crema hover:bg-rosaoscuro transition disabled:bg-petalo disabled:text-oro disabled:cursor-not-allowed">{label}</button>
      </div>
    </article>);
};

const CatalogView=({products,quantityOf,onAdd})=>products.length===0
  ?<p className="max-w-6xl mx-auto px-4 py-16 text-center text-oro font-serif text-2xl">We couldn’t find any gifts matching your search.</p>
  :<div className="max-w-6xl mx-auto px-4 pb-16 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
    {products.map(p=><ProductCardView key={p.id} product={p} quantityInCart={quantityOf(p.id)} onAdd={onAdd}/>)}
  </div>;

const Field=({label,error,children})=><label className="block text-sm font-semibold text-cafe">{label}{children}{error&&<span className="block text-xs text-rosaoscuro mt-1">{error}</span>}</label>;
const inputClass="mt-1 w-full rounded-xl border border-rosa/60 bg-white px-3 py-2 text-sm font-normal text-tinta outline-none focus:border-rosaoscuro";

const InventoryRowView=({product,onEdit,onDelete})=>{
  const [confirming,setConfirming]=useState(false);
  return(
    <li className="flex items-center gap-3 bg-white rounded-2xl border border-rosa/30 p-3">
      <div className="w-14 h-14 rounded-xl overflow-hidden shrink-0"><ImageSlot src={product.imageUrl} alt="" label=""/></div>
      <div className="flex-1 min-w-0"><p className="font-bold text-cafe truncate">{product.name}</p><p className="text-xs text-tinta/70">{product.category} · {CurrencyFormatter.format(product.price)} · Stock: {product.stock}</p></div>
      {confirming
        ?<div className="flex items-center gap-1 text-xs"><span className="hidden sm:inline text-rosaoscuro font-semibold">Delete?</span>
          <button onClick={()=>onDelete(product.id)} className="px-3 py-1.5 rounded-full bg-rosaoscuro text-white font-bold">Yes</button>
          <button onClick={()=>setConfirming(false)} className="px-3 py-1.5 rounded-full bg-petalo text-cafe font-bold">No</button></div>
        :<div className="flex gap-1"><button onClick={()=>onEdit(product)} className="p-2 rounded-full hover:bg-petalo text-cafe" aria-label="Edit"><Icon name="edit" size={18}/></button>
          <button onClick={()=>setConfirming(true)} className="p-2 rounded-full hover:bg-petalo text-rosaoscuro" aria-label="Delete"><Icon name="trash" size={18}/></button></div>}
    </li>);
};

const AdminInventoryView=({products,form,onDelete})=>{
  const {draft,errors,isEditing,isUploading,changeField,startEditing,pickImage,submit,reset}=form;
  return(
    <div className="max-w-6xl mx-auto px-4 py-8 grid lg:grid-cols-5 gap-8 pb-16">
      <section className="lg:col-span-2 bg-white rounded-3xl border border-rosa/30 p-5 space-y-3 h-fit">
        <h2 className="font-serif text-3xl font-bold text-cafe">{isEditing?'Edit gift':'New gift'}</h2>
        <div className="aspect-[4/3] rounded-2xl overflow-hidden relative">
          <ImageSlot src={draft.imageUrl} alt="Preview" label="Photo preview"/>
          {draft.imageUrl&&!isUploading&&<button type="button" onClick={()=>changeField('imageUrl','')} className="absolute top-2 right-2 px-3 py-1.5 rounded-full bg-white/95 text-rosaoscuro text-xs font-bold shadow" aria-label="Remove photo">Remove photo</button>}
        </div>
        <Field label="Arrangement photo" error={errors.imageUrl}>
          <input type="file" accept="image/png,image/jpeg,image/webp" disabled={isUploading} onChange={e=>{pickImage(e.target.files[0]);e.target.value=''}} className="mt-1 block w-full text-xs file:mr-3 file:rounded-full file:border-0 file:bg-petalo file:px-4 file:py-2 file:font-bold file:text-cafe disabled:opacity-60"/>
          {isUploading&&<span className="block text-xs text-oro mt-2">Processing photo…</span>}</Field>
        <Field label="…or paste an image link"><input value={draft.imageUrl.startsWith('data:')?'':draft.imageUrl} onChange={e=>changeField('imageUrl',e.target.value)} placeholder="https://" className={inputClass}/></Field>
        <Field label="Name" error={errors.name}><input value={draft.name} onChange={e=>changeField('name',e.target.value)} className={inputClass}/></Field>
        <Field label="Category" error={errors.category}><select value={draft.category} onChange={e=>changeField('category',e.target.value)} className={inputClass}>{Object.values(CATEGORIES).map(c=><option key={c}>{c}</option>)}</select></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Price (COP)" error={errors.price}><input type="number" min="0" value={draft.price} onChange={e=>changeField('price',e.target.value)} className={inputClass}/></Field>
          <Field label="Stock" error={errors.stock}><input type="number" min="0" value={draft.stock} onChange={e=>changeField('stock',e.target.value)} className={inputClass}/></Field></div>
        <Field label="Description" error={errors.description}><textarea rows="3" value={draft.description} onChange={e=>changeField('description',e.target.value)} className={inputClass}/></Field>
        <div className="flex gap-2 pt-1">
          <button onClick={submit} className="flex-1 py-2.5 rounded-full bg-cafe text-crema font-bold hover:bg-rosaoscuro transition">{isEditing?'Save changes':'Create gift'}</button>
          {isEditing&&<button onClick={reset} className="px-4 rounded-full bg-petalo text-cafe font-bold">Cancel</button>}</div>
      </section>
      <section className="lg:col-span-3">
        <h2 className="font-serif text-3xl font-bold text-cafe mb-3">Inventory ({products.length})</h2>
        <ul className="space-y-2">{products.map(p=><InventoryRowView key={p.id} product={p} onEdit={startEditing} onDelete={onDelete}/>)}</ul>
      </section>
    </div>);
};

const CartDrawerView=({cart})=>{
  if(!cart.isOpen)return null;
  const copy=()=>{try{navigator.clipboard.writeText(cart.lastOrder.message)}catch{}};
  return(
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="absolute inset-0 bg-tinta/40" onClick={cart.close}/>
      <aside className="relative w-full max-w-md bg-crema h-full flex flex-col shadow-2xl">
        <div className="flex items-center justify-between p-4 border-b border-rosa/40"><h2 className="font-serif text-3xl font-bold text-cafe">Your flower basket</h2><button onClick={cart.close} aria-label="Close" className="p-2 text-cafe"><Icon name="close"/></button></div>
        {cart.lastOrder
          ?<div className="flex-1 overflow-y-auto p-4 space-y-4"><p className="font-serif text-2xl text-cafe">Order ready! 🌸</p>
            <p className="text-sm text-tinta/80">We updated the inventory. Send this summary via WhatsApp:</p>
            <pre className="whitespace-pre-wrap text-sm bg-white rounded-2xl border border-rosa/40 p-4 font-sans">{cart.lastOrder.message}</pre>
            <a href={cart.lastOrder.url} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-2 py-3 rounded-full bg-rosaoscuro text-white font-bold"><Icon name="send" size={18}/>Open WhatsApp</a>
            <button onClick={copy} className="w-full flex items-center justify-center gap-2 py-2.5 rounded-full bg-petalo text-cafe font-bold"><Icon name="copy" size={18}/>Copy summary</button></div>
          :<><div className="flex-1 overflow-y-auto p-4 space-y-3">
            {cart.synchronizedItems.length===0&&<p className="text-center text-oro py-12">Your basket is empty. Pick a little gift!</p>}
            {cart.synchronizedItems.map(({product,quantity})=>(
              <div key={product.id} className="flex gap-3 bg-white rounded-2xl p-3 border border-rosa/30">
                <div className="w-16 h-16 rounded-xl overflow-hidden shrink-0"><ImageSlot src={product.imageUrl} alt="" label=""/></div>
                <div className="flex-1 min-w-0"><p className="font-bold text-cafe text-sm leading-snug">{product.name}</p><p className="text-xs text-rosaoscuro font-semibold">{CurrencyFormatter.format(product.price*quantity)}</p>
                  <div className="flex items-center gap-2 mt-1.5">
                    <button onClick={()=>cart.decrease(product.id)} className="w-7 h-7 rounded-full bg-petalo text-cafe flex items-center justify-center" aria-label="Remove one"><Icon name="minus" size={14}/></button>
                    <span className="text-sm font-bold w-5 text-center">{quantity}</span>
                    <button disabled={!product.canAddMore(quantity)} onClick={()=>cart.increase(product.id)} className="w-7 h-7 rounded-full bg-petalo text-cafe flex items-center justify-center disabled:opacity-40" aria-label="Add one"><Icon name="plus" size={14}/></button>
                    <button onClick={()=>cart.remove(product.id)} className="ml-auto text-oro" aria-label="Remove"><Icon name="trash" size={16}/></button></div></div>
              </div>))}
            {cart.synchronizedItems.length>0&&<label className="block text-sm font-semibold text-cafe pt-2">Gift card message (optional)
              <textarea rows="3" value={cart.dedication} onChange={e=>cart.setDedication(e.target.value)} placeholder="Write a few kind words…" className={inputClass}/></label>}
          </div>
          <div className="p-4 border-t border-rosa/40 space-y-3 bg-white/60">
            <div className="flex justify-between font-bold text-cafe"><span>Total ({cart.summary.units} {cart.summary.units===1?'gift':'gifts'})</span><span>{CurrencyFormatter.format(cart.summary.total)}</span></div>
            <button disabled={cart.synchronizedItems.length===0} onClick={cart.confirmOrder} className="w-full flex items-center justify-center gap-2 py-3 rounded-full bg-cafe text-crema font-bold hover:bg-rosaoscuro transition disabled:bg-petalo disabled:text-oro"><Icon name="send" size={18}/>Confirm order via WhatsApp</button></div></>}
      </aside>
    </div>);
};

const ARCHITECTURE_LAYERS=Object.freeze([
  {name:'Model',tag:'M',files:'FloralProductModel · CartModel · CurrencyFormatter',text:'Business rules in plain JavaScript: validate(), toPersistenceDTO(), cart totals and the WhatsApp message. It knows nothing about React or storage.'},
  {name:'Repository',tag:'R',files:'FloralProductRepository · ImageProcessor',text:'The only place that touches localStorage. Offers create, read/subscribe, update, delete and seedIfEmpty, and notifies subscribers when something changes.'},
  {name:'Controllers',tag:'C',files:'useProductController · useProductFormController · useCartController',text:'Hooks that connect Model and Repository: filters, CRUD, stock sync with the basket and automatic inventory decrement when an order is confirmed.'},
  {name:'Views',tag:'V',files:'NavbarView · HeroBannerView · ProductCardView · AdminInventoryView · CartDrawerView',text:'Declarative components that only receive props and emit events. No business logic or data access.'}
]);
const CLEAN_CODE_RULES=Object.freeze(['Intention-revealing names','Single responsibility per class, hook and component','Frozen constants, no magic values','Small, pure functions without mutations','Inline SVG icons, no fragile libraries']);

const ArchitectureModalView=({isOpen,onClose})=>isOpen?(
  <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
    <div className="absolute inset-0 bg-tinta/50" onClick={onClose}/>
    <div className="relative bg-crema rounded-3xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 shadow-2xl">
      <button onClick={onClose} aria-label="Close" className="absolute top-4 right-4 text-cafe"><Icon name="close"/></button>
      <h2 className="font-serif text-3xl font-bold text-cafe">MVC &amp; Clean Code</h2>
      <p className="text-sm text-tinta/75 mt-1 mb-4">How this application is organized, layer by layer.</p>
      <div className="space-y-3">{ARCHITECTURE_LAYERS.map(l=>
        <div key={l.name} className="flex gap-3 bg-white rounded-2xl p-3 border border-rosa/30">
          <span className="w-10 h-10 shrink-0 rounded-full bg-rosaoscuro text-white font-serif text-xl font-bold flex items-center justify-center">{l.tag}</span>
          <div><p className="font-bold text-cafe">{l.name}</p><p className="text-xs text-oro font-semibold">{l.files}</p><p className="text-sm text-tinta/80 mt-1">{l.text}</p></div></div>)}</div>
      <h3 className="font-serif text-2xl font-bold text-cafe mt-5 mb-2">Clean Code rules</h3>
      <ul className="text-sm space-y-1 list-disc pl-5 text-tinta/85">{CLEAN_CODE_RULES.map(r=><li key={r}>{r}</li>)}</ul>
    </div></div>):null;

/* ============ COMPOSITION (SPA) ============ */
const repository=new FloralProductRepository(window.localStorage);

function App(){
  const route=useRoute();
  const [isArchitectureOpen,setArchitectureOpen]=useState(false);
  const catalog=useProductController(repository);
  const form=useProductFormController(catalog.saveProduct);
  const cart=useCartController(catalog.products,repository);
  return(
    <div className="min-h-screen">
      <NavbarView route={route} cartUnits={cart.summary.units} onOpenCart={cart.open} onOpenArchitecture={()=>setArchitectureOpen(true)}/>
      <main>
        {route===ROUTES.CATALOG
          ?<><HeroBannerView showcase={catalog.products.filter(p=>p.imageUrl).slice(0,3)}/>
            <CatalogFilterBarView query={catalog.query} onQueryChange={catalog.setQuery} category={catalog.category} onCategoryChange={catalog.setCategory}/>
            <CatalogView products={catalog.visibleProducts} quantityOf={cart.quantityOf} onAdd={cart.increase}/></>
          :<AdminInventoryView products={catalog.products} form={form} onDelete={catalog.deleteProduct}/>}
      </main>
      <footer className="border-t border-rosa/40 py-6 text-center text-sm text-oro font-serif italic">The Petite Rose · Elegance in every detail 🌸</footer>
      <CartDrawerView cart={cart}/>
      <ArchitectureModalView isOpen={isArchitectureOpen} onClose={()=>setArchitectureOpen(false)}/>
    </div>);
}
export default App;
