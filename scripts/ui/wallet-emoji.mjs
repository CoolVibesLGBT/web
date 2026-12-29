import assert from 'node:assert/strict';
import fs from 'node:fs';
import { browser, root, setup } from './fixture.mjs';
const cases=[
 {width:320,language:'tr',theme:'light'},
 {width:390,language:'en',theme:'dark'},
 {width:820,language:'ar',theme:'dark',large:true},
 {width:1440,language:'tr',theme:'light'},
];
if(process.env.CHECK_ALL_LOCALES==='1'){
 for(const entry of fs.readdirSync(`${root}/src/locales`,{withFileTypes:true})){
  if(entry.isDirectory()&&!cases.some(item=>item.width===320&&item.language===entry.name)){
   cases.push({width:320,language:entry.name,theme:cases.length%2?'dark':'light'});
  }
 }
}
try {
 for (const item of cases) {
  const {context,page,errors}=await setup(item);
  const locale=JSON.parse(fs.readFileSync(`${root}/src/locales/${item.language}/common.json`));
  let unavailable=true;
  const transactions=[
   {id:'1',kind:'tip',incoming:false,amount:'2.25',created_at:'2026-11-01T12:00:00Z'},
   {id:'2',kind:'gift',incoming:true,amount:'10.00',created_at:'2026-10-31T12:00:00Z'},
  ];
  await page.route('http://localhost:4001/**',route=>{
   const req=route.request();
   const action=new URL(req.url()).searchParams.get('action')??req.postData()?.match(/name="action"\r\n\r\n([^\r]+)/)?.[1];
   if(action!=='user.transactions')return route.fallback();
   if(unavailable)return route.fulfill({status:503,json:{message:'Fixture unavailable'}});
   return route.fulfill({json:{success:true,data:{balance:'7.75',transactions}}});
  });
  await page.goto('http://localhost:5173/wallet');
  const wallet=page.locator('.cv-wallet-main');
  await wallet.getByRole('alert').waitFor();
  assert.equal(await wallet.locator('.cv-wallet-balance-card').count(),0);
  unavailable=false;
  await wallet.getByRole('button',{name:locale.nearby.try_again,exact:true}).click();
  await wallet.getByRole('heading',{name:'7.75',exact:true}).waitFor();
  await wallet.getByText(locale.wallet.transfers_unavailable,{exact:true}).waitFor();
  assert.equal(await wallet.getByRole('button',{name:locale.wallet.deposit,exact:true}).count(),0);
  assert.equal(await wallet.getByRole('button',{name:locale.wallet.withdraw,exact:true}).count(),0);
  assert(await wallet.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await wallet.getByRole('tab',{name:locale.wallet.history,exact:true}).click();
  await wallet.locator('.cv-wallet-balance-card').waitFor({state:'detached'});
  await wallet.getByText('+10.00',{exact:true}).waitFor();
  assert.deepEqual(await wallet.locator('.cv-wallet-amount').allTextContents(),['−2.25','+10.00']);
  assert(await wallet.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  // Open from another screen before the lazy home route has mounted.
  await page.getByRole('button',{name:locale.create_post.title,exact:true}).first().click();
  const composer=page.locator('.cv-modal-glass-panel').filter({has:page.locator('.lexical-editor')});
  await composer.getByRole('heading',{name:locale.create_post.title,exact:true}).waitFor();
  await composer.getByRole('button',{name:locale.create_post.submit,exact:true}).waitFor();
  await page.waitForURL('http://localhost:5173/');
  assert(await composer.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'composer fits the viewport');
  const editor=composer.locator('.lexical-editor[contenteditable="true"]');
  await editor.fill('Before After');
  await editor.press('Home');await editor.press('ArrowRight');
  // Set a deterministic caret independently of platform Home-key behavior.
  await editor.evaluate(el=>{const text=el.querySelector('[data-lexical-text]')?.firstChild; const range=document.createRange();range.setStart(text,7);range.collapse(true);const selection=getSelection();selection.removeAllRanges();selection.addRange(range);});
  await composer.getByRole('button',{name:locale.create_post.toolbar_emoji,exact:true}).click();
  const picker=page.locator('.cv-emoticon-inline');await picker.waitFor();
  const emoji=picker.locator('button.cv-emoji-item').first();await emoji.waitFor();
  const value=await emoji.textContent();
  assert(value);
  const artwork=await emoji.locator('.cv-emoji-art').count();
  await emoji.click();
  await picker.waitFor({state:'hidden'});
  await page.waitForFunction(value=>document.querySelector('.lexical-editor')?.textContent===`Before ${value}After`,value);
  assert.equal(await editor.locator('.emoji-inner').innerText(),value);
  assert.equal(await editor.locator('.cv-emoji-art').count(),artwork,'picker and editor share the platform emoji renderer');
  assert.equal((await editor.textContent()).includes('undefined'),false);
  assert.equal(await page.locator('vite-error-overlay').count(),0);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({width:item.width,language:item.language,wallet:true,sharedEmoji:true}));
  await context.close();
 }
} finally {await browser.close();}
