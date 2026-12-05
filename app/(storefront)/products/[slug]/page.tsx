import { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ChevronRight, Truck, RotateCcw, Shield } from "lucide-react"
import { ProductGallery } from "@/components/products/product-gallery"
import { ProductGrid } from "@/components/products/product-grid"
import { ProductAccordion } from "@/components/products/product-accordion"
import { ProductInfo } from "@/components/products/product-info"
import { ProductRating } from "@/components/reviews/product-rating"
import { ReviewsSection } from "@/components/reviews/reviews-section"
import { createClient } from "@/lib/supabase/server"
import { MetaViewContent } from "@/components/analytics/meta-pixel-events"

interface PageProps {
  params: Promise<{ slug: string }>
}

// Strip markdown syntax for contexts that require plain text (meta tags, JSON-LD).
function toPlainText(markdown: string | null | undefined, maxLength?: number): string | undefined {
  if (!markdown) return undefined
  const plain = markdown
    .replace(/[#*_`>[\]()~-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return maxLength ? plain.slice(0, maxLength) : plain
}

interface ProductVariantDB {
  id: string
  size: string
  sku: string
  price_override: number | null
  compare_at_price: number | null
  stock_quantity: number
}

interface ProductCategoryDB {
  name: string
  slug: string
}

interface ProductFromDB {
  id: string
  name: string
  slug: string
  description: string | null
  base_price: number
  images: string[] | null
  category_id: string | null
  categories: ProductCategoryDB | null
  variants: ProductVariantDB[]
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params
  const supabase = await createClient()

  const { data: rawProduct } = await supabase
    .from('products')
    .select('name, description')
    .filter('slug', 'eq', slug)
    .eq('is_active', true)
    .single()

  const product = rawProduct as { name: string; description: string | null } | null

  if (!product) {
    return { title: "Product Not Found" }
  }

  const plainDescription = toPlainText(product.description, 160)

  return {
    title: `${product.name} | Dapperr Drift Premium Streetwear`,
    description: plainDescription
      ? `${plainDescription} Shop ${product.name} at Dapperr Drift, India's premium streetwear brand.`
      : `Shop ${product.name} at Dapperr Drift — premium streetwear designed in India. High-quality materials, bold oversized cuts, and fast PAN-India shipping.`,
    keywords: [
      product.name,
      'Dapperr Drift',
      'premium streetwear India',
      `buy ${product.name} online`,
      'streetwear clothing brand India',
    ],
    alternates: {
      canonical: `https://dapperrdrift.com/products/${slug}`,
    },
    openGraph: {
      title: `${product.name} | Dapperr Drift`,
      description: plainDescription ?? `Shop ${product.name} at Dapperr Drift, India's premium streetwear brand.`,
      url: `https://dapperrdrift.com/products/${slug}`,
      type: 'website',
    },
  }
}

export default async function ProductDetailPage({ params }: PageProps) {
  const { slug } = await params
  const supabase = await createClient()

  const { data: rawProduct } = await supabase
    .from('products')
    .select(`
      id,
      name,
      slug,
      description,
      base_price,
      images,
      category_id,
      categories(name, slug),
      variants(id, size, sku, price_override, compare_at_price, stock_quantity)
    `)
    .filter('slug', 'eq', slug)
    .eq('is_active', true)
    .single()

  const product = rawProduct as unknown as ProductFromDB | null;

  if (!product) {
    notFound()
  }

  // Fetch related products from the same category
  const { data: relatedRaw } = await supabase
    .from('products')
    .select('id, name, slug, base_price, images, categories(name, slug), variants(price_override, compare_at_price)')
    .eq('is_active', true)
    .eq('category_id', product.category_id || '')
    .neq('id', product.id)
    .limit(4)

  const relatedProducts = (relatedRaw ?? []).map((p: any) => ({
    id: p.id,
    name: p.name,
    slug: p.slug || p.id,
    price: p.variants?.[0]?.price_override ?? p.base_price,
    compareAtPrice: p.variants?.[0]?.compare_at_price ?? null,
    image: p.images?.[0] ?? null,
    category: p.categories?.name ?? '',
  }))

  const { data: ratingStats } = await supabase
    .from('product_review_stats')
    .select('average_rating, total_reviews')
    .eq('product_id', product.id)
    .maybeSingle()

  const price = product.variants?.[0]?.price_override ?? product.base_price
  const compareAtPrice = product.variants?.[0]?.compare_at_price ?? null
  const hasDiscount = !!compareAtPrice && compareAtPrice > price
  const images: string[] = product.images ?? []
  const category = product.categories?.name ?? 'Apparel'
  const categorySlug = product.categories?.slug ?? 'apparel'

  // Map variants for VariantSelector
  const variants = product.variants.map((v) => ({
    id: v.id,
    size: v.size,
    stock_quantity: v.stock_quantity,
    sku: v.sku,
  }))

  const productSchema = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: toPlainText(product.description),
    image: images.map((img) => img),
    brand: { '@type': 'Brand', name: 'Dapperr Drift' },
    offers: {
      '@type': 'Offer',
      priceCurrency: 'INR',
      price: price,
      availability: 'https://schema.org/InStock',
      seller: {
        '@type': 'Organization',
        name: 'Dapperr Drift',
        url: 'https://dapperrdrift.com',
      },
      url: `https://dapperrdrift.com/products/${product.slug}`,
      areaServed: { '@type': 'Country', name: 'India' },
    },
    category: category,
    ...(ratingStats?.total_reviews && ratingStats.average_rating
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: Number(ratingStats.average_rating),
            reviewCount: ratingStats.total_reviews,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
  }

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://dapperrdrift.com' },
      { '@type': 'ListItem', position: 2, name: 'Shop', item: 'https://dapperrdrift.com/products' },
      { '@type': 'ListItem', position: 3, name: category, item: `https://dapperrdrift.com/products?category=${categorySlug}` },
      { '@type': 'ListItem', position: 4, name: product.name, item: `https://dapperrdrift.com/products/${product.slug}` },
    ],
  }

  return (
    <div>
      <MetaViewContent
        data={{
          content_ids: [product.id],
          content_name: product.name,
          content_type: 'product',
          content_category: category,
          contents: [{ id: product.id, quantity: 1, item_price: price }],
          value: price,
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(productSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      {/* Breadcrumb */}
      <nav data-aos="fade-down" className="mx-auto max-w-7xl px-4 pt-6 pb-4 lg:px-8">
        <ol className="no-scrollbar flex items-center gap-2 overflow-x-auto whitespace-nowrap body-md text-muted-foreground">
          <li>
            <Link href="/" className="hover:text-primary transition-colors">Home</Link>
          </li>
          <ChevronRight className="h-4 w-4" />
          <li>
            <Link href="/products" className="hover:text-primary transition-colors">Shop</Link>
          </li>
          <ChevronRight className="h-4 w-4" />
          <li>
            <Link href={`/products?category=${categorySlug}`} className="hover:text-primary transition-colors">
              {category}
            </Link>
          </li>
          <ChevronRight className="h-4 w-4" />
          <li className="text-foreground font-medium">{product.name}</li>
        </ol>
      </nav>

      {/* Product details */}
      <div className="mx-auto max-w-7xl px-4 py-6 sm:py-8 lg:px-8">
        <div className="grid items-start gap-6 sm:gap-8 lg:grid-cols-2 lg:gap-12">
          {/* Gallery */}
          <div data-aos="fade-right" className="lg:sticky lg:top-32">
            <ProductGallery
              images={images.length > 0 ? images : ['/placeholder.jpg']}
              productName={product.name}
            />
          </div>

          {/* Product info */}
          <div data-aos="fade-left" data-aos-delay="100" className="space-y-6">
            <div>
              <Link href={`/products?category=${categorySlug}`} className="label-md text-primary hover:underline">
                {category}
              </Link>
              <h1 className="mt-2 text-3xl font-bold leading-tight text-foreground sm:display-md">{product.name}</h1>
              <a href="#reviews" className="mt-3 inline-block"><ProductRating productId={product.id} /></a>
              <p className="mt-3 flex items-baseline gap-2 sm:mt-4">
                <span className="headline-md text-foreground">
                  ₹{price.toLocaleString('en-IN')}
                </span>
                {hasDiscount && (
                  <span className="body-lg text-muted-foreground line-through">
                    ₹{compareAtPrice!.toLocaleString('en-IN')}
                  </span>
                )}
              </p>
              <p className="mt-1 body-md text-muted-foreground">Inclusive of all taxes</p>
            </div>

            <ProductInfo productName={product.name} variants={variants} />

            {/* Trust badges */}
            <div data-aos="fade-up" className="grid grid-cols-3 gap-2 border-y border-border py-5 sm:gap-4 sm:py-6">
              <div className="flex flex-col items-center text-center gap-2">
                <Truck className="h-5 w-5 text-primary" />
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:body-md sm:normal-case sm:tracking-normal">Free Shipping</span>
              </div>
              <div className="flex flex-col items-center text-center gap-2">
                <RotateCcw className="h-5 w-5 text-primary" />
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:body-md sm:normal-case sm:tracking-normal">30-Day Returns</span>
              </div>
              <div className="flex flex-col items-center text-center gap-2">
                <Shield className="h-5 w-5 text-primary" />
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:body-md sm:normal-case sm:tracking-normal">Secure Payment</span>
              </div>
            </div>

            <ProductAccordion
              description={product.description}
              care={['Handle with care', 'Follow label instructions']}
            />
          </div>
        </div>
      </div>

      <ReviewsSection productId={product.id} />

      {/* Related products */}
      {relatedProducts.length > 0 && (
        <section className="bg-surface-container-highest border-t border-border">
          <div className="mx-auto max-w-7xl px-4 py-14 sm:py-20 lg:px-8">
            <div data-aos="fade-up" className="mb-8 flex flex-col items-center space-y-3 text-center sm:mb-12 sm:space-y-4">
              <h2 className="display-sm text-foreground font-serif tracking-tight">Our Personal Recommendation</h2>
              <p className="body-lg text-muted-foreground max-w-2xl">
                Specially curated pieces from our {category} collection that pair perfectly with this item.
              </p>
            </div>
            
            <div className="relative rounded-2xl border border-border/50 bg-surface p-4 shadow-sm sm:p-8">
              <div className="absolute inset-0 bg-linear-to-tr from-primary/5 to-transparent blur-2xl -z-10 rounded-[3rem]" />
              <ProductGrid products={relatedProducts} />
            </div>
          </div>
        </section>
      )}
    </div>
  )
}
