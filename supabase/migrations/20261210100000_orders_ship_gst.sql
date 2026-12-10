/*
  # Consignee (ship-to) GSTIN on orders

  Optional GSTIN of the consignee, printed in the "Consignee (Ship to)" block
  of the tax invoice. Buyer (bill-to) GSTIN stays in orders.bill_gst and still
  decides the place of supply (CGST+SGST vs IGST).
*/

ALTER TABLE orders ADD COLUMN IF NOT EXISTS ship_gst text;
