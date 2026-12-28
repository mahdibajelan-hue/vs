-- The owner's decision: everybody gives the authenticator's code at sign-in; whoever has none sets it up at the next sign-in. The general switch for
-- signatures is off: the ones that need a code ask for it by themselves (016, esign/006). Applied once; the admin can change both in «امنیت و پیامک».
-- Undo: update sec_settings set login_2fa = 'optional' where id = 1;
update sec_settings set login_2fa = 'required', sign_2fa = false,
  login_methods = case when 'totp' = any (login_methods) then login_methods else array_append(login_methods, 'totp') end,
  sign_methods = case when 'totp' = any (sign_methods) then sign_methods else array_append(sign_methods, 'totp') end where id = 1;
