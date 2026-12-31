/** the SMS with a person's sign-in details, when no SMS.ir template is set (or a value is too long for one) */
export const accessText = (x: { email: string; password?: string; link?: string; site: string }): string =>
  `سامانه فرین\nمشخصات ورود شما\nنشانی: ${x.site}\nنام کاربری: ${x.email}\n${x.link ? `لینک یک‌بارمصرف ورود: ${x.link}` : `رمز اولیه: ${x.password}\nدر اولین ورود، رمز تازه‌ای انتخاب کنید.`}`
