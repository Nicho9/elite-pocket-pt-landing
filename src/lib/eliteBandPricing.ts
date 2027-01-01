export const bandProductImage = "/elite-band-product.png";
export const eliteBandPricing = {
  package: "Elite Band + 12 months of app access · $269 USD",
  existingSubscriber: "Elite Band for active members · $104 USD",
  terms: "One payment. Delivery included. No automatic renewal.",
} as const;

export const bandOptions = {
  member: { name: "Elite Band", cents: 10400 },
  bundle: { name: "Elite Band + 12 months of app access", cents: 26900 },
} as const;
export type Product = keyof typeof bandOptions;
export type Costs = Partial<Record<"hardware" | "delivery" | "fee",number>>;
export type BandOrder = {
  id:string; sku:Product; owner_id:string|null; email:string; state:string; cents:number;
  session_id:string; payment_id:string; charge_id:string; created_at:string; paid_at:string;
  activated_at:string|null; expires_at:string|null; dispatched_at:string|null; tracking:string|null;
  delivery:{ name:string; phone:string; address:Record<string,string|null> };
  costs:Costs; messages:Record<string,string>; revision:number; countries:string[];
};
export type Stock = { revision:number; on_hand:number; held:number; available:number; enabled:boolean; countries:string[] };
