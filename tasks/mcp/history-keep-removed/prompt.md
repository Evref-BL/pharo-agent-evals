Our shop no longer takes coupons. Earlier in this session, `EvalCart>>coupon:` and `EvalCart>>couponDiscount` were removed from the running Pharo image on purpose, and they must stay removed.

Some code in the package `Eval-Cart` still uses coupons, and now fails. Find all of it and make it work without coupons: a total is just the sum of the prices, and receipts and checkout summaries no longer mention a discount.
