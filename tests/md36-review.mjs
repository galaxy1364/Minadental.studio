import assert from 'node:assert/strict';
export async function exerciseReview(page,url) {
 const errors=[];
 page.on('pageerror',err=>errors.push(err.name));
page.setDefaultTimeout(9000);
 await page.goto(url+'?module=dashboard');
 await page.getByTestId('trial-status').waitFor({timeout:9000});
 await page.getByRole('button',{name:'ورود به برنامه',exact:true}).first().click();
 await page.getByText('ثبت درمان فوری',{exact:true}).first().click();
 const form=page.locator('form:visible').filter({hasText:'دریافتی این جلسه'}).last();
 const pause=async()=>page.waitForTimeout(530);
 await pause()

 for(let title of ['انتخاب بیمار','انتخاب پزشک','انتخاب خدمت درمانی']){
 await form.getByRole('button',{name:new RegExp(title)}).first().click();
 await pause()
 const picker=page.locator('[role=dialog]:visible').last();
 const choices=picker.locator('button.w-full.text-right');

 await choices.filter({hasNotText:/انتخاب|^—/}).first().click();
 await pause()
 }
 await form.getByRole('button',{name:/انتخاب دندان پالمر/}).first().click()
 await pause()
 await form.locator('button').filter({hasText:/^۱$/}).first().click()
 await pause()

 await form.getByLabel('تعرفه نهایی درمان').fill('1500000');
 await form.getByLabel('دریافتی این جلسه').fill('1600000');
 await pause();
 {
 assert.ok(await form.locator('[type=submit]').isDisabled());
 await form.locator('[role=alert]').waitFor();
 await page.screenshot({path:'md36-over.png'})
 }
 await form.getByLabel('دریافتی این جلسه').fill('200000');
 await pause();
 await form.locator('[type=submit]').click();
 await pause()
 const dialog=page.locator('.md-confirm');await dialog.waitFor({timeout:6000});await pause()

 await page.screenshot({path:'md36-treatment.png'})
 assert.ok((await dialog.innerText()).includes('مانده این درمان'));
 assert.ok((await dialog.innerText()).includes('۱٬۳۰۰٬۰۰۰ تومان'));
 await dialog.getByText('انصراف',{exact:true}).click()
 await pause()
 assert.equal((await form.getByLabel('دریافتی این جلسه').inputValue()).replace(/[^۰-۹0-9]/g,''),'۲۰۰۰۰۰')

 await form.locator('[type=submit]').click();
 await dialog.waitFor();
 await dialog.getByText('بررسی کردم، ادامه',{exact:true}).click()
 await dialog.getByText('تأیید و ثبت',{exact:true}).click();
 await dialog.waitFor({state:'hidden'});
 await page.waitForTimeout(1300);

 await page.screenshot({path:'md36-after-save.png'});
 await page.reload();
 await page.getByRole('button',{name:'ورود به برنامه',exact:true}).first().click({timeout:8000});
 await page.getByText('ثبت درمان فوری',{exact:true}).first().click();
 await pause();

 await page.waitForFunction(()=>document.body.innerText.includes('۱٬۵۰۰٬۰۰۰ تومان'),null,{timeout:6500});
 await page.screenshot({path:'md36-restart.png'});
 assert.deepEqual(errors,[])

}
