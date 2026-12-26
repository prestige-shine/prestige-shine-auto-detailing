# Phase 5: Service price list (local preview)
No database migration. This reusable line-item picker reads the site's existing pricing and ceramic package configuration. No public-facing price or service code is changed.
- Full detail: choose the size explicitly, then the price list date. Existing scheduled Jan 1, 2027 values apply when date is on/after that day (Atlantic shop date).
- Full detail + paint enhancement: existing combo by size. Paint correction/add-ons: editable starting price from configuration.
- Interior, exterior, maintenance, tractor and fleet are custom-priced. Ceramic shows the normal starting-price reference but leaves the final amount blank. Promotions and negotiated prices are intentionally not applied automatically. No automatic tax, condition surcharge or warranty promise.
- Add service inserts into an entirely unused line, otherwise appends a new one, never overwrites a partially typed item, and respects existing 50-item limit. Accepted quote conversions remain locked.
- Price-list date selects the starting price only; it doesn't change any billing dates. Confirm the actual amount before saving/issuing.
- Manual test in John Test customer history: New quote, Full detail, Regular / Mid-Size SUVs, price list date Jan 1, 2027, Add service; confirm $250.00. Then select Prestige Elite and add; confirm price blank and reference $1,450.00. Cancel without saving unless further testing desired.
- Tests cover date switching, custom-price behavior and safe insertion.
