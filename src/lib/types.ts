export interface Profile {
  id: string
  email: string
  first_name: string
  last_name: string
  avatar_url: string | null
  job_title: string | null
  phone: string | null
  is_active: boolean
  created_at: string
}

export interface Company {
  id: string
  name: string
  slug: string
  color: string
  logo_url: string | null
  created_at: string
}

// ---------- Tableau « Idées produits » (Amazon FBA) ----------
export type ProductVerdict = 'bon' | 'moyen' | 'a_eviter'

export interface ProductColumn {
  id: string
  company_id: string
  name: string
  position: number
  is_store: boolean
  is_protected: boolean
  created_at: string
}

export interface ProductCard {
  id: string
  company_id: string
  column_id: string
  title: string
  image_url: string | null
  ean: string | null
  asin: string | null
  amazon_url: string | null
  supplier_url: string | null
  buy_price: number | null
  sell_price: number | null
  amazon_fees: number | null
  profit: number | null
  roi: number | null
  monthly_sales: number | null
  bsr: number | null
  notes: string | null
  received_at: string | null
  verdict: ProductVerdict | null
  in_cart: boolean
  /** Quantité (à acheter / en stock), facultative. */
  quantity: number | null
  /** Chemins des photos dans le stockage « product-photos » ; la première sert de couverture. */
  photos: string[]
  created_by: string | null
  created_at: string
  updated_at: string
}
