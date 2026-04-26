const path = require("path")
const express = require("express")
const mongoose = require("mongoose")
const dotenv = require("dotenv")
const cookieParser = require("cookie-parser")
const jwt = require("jsonwebtoken")
const crypto = require("crypto")
const fs = require("fs")
const multer = require("multer")
const { OAuth2Client } = require("google-auth-library")
const compression = require("compression")
const User = require("./models/user")
const Topic = require("./models/topic")
const Product = require("./models/product")
const Banner = require("./models/banner")
const { checkUser, protect } = require("./middleware/authMiddleware")
const app = express()

dotenv.config()

const PORT = process.env.PORT || 3002
const ADMIN_EMAIL = "buxxos.sv@gmail.com"
const requireAdmin = (req, res, next) => {
  if (!req.user || req.user.email !== ADMIN_EMAIL) return res.status(403).redirect("/")
  next()
}

const uploadStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const slug = String(req.params?.slug || "producto")
    const dest = path.join(__dirname, "public", "uploads", "products", slug)
    try {
      fs.mkdirSync(dest, { recursive: true })
    } catch (err) {
      return cb(err)
    }
    cb(null, dest)
  },
  filename: (req, file, cb) => {
    const ext = path.extname(String(file.originalname || "")).toLowerCase() || ".jpg"
    const safeExt = [".jpg", ".jpeg", ".png", ".webp"].includes(ext) ? ext : ".jpg"
    const name = `img-${Date.now()}-${crypto.randomBytes(6).toString("hex")}${safeExt}`
    cb(null, name)
  }
})

const uploadCreate = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 } // 50MB for videos
})
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 } // 50MB for videos
})

const safeAdminModel = (val) => {
  const m = String(val || "").toLowerCase().trim()
  if (["celular", "audifonos", "perfume", "estandar"].includes(m)) return m
  return "estandar"
}

const safeImageExtFromName = (originalName) => {
  const ext = path.extname(String(originalName || "")).toLowerCase()
  if ([".jpg", ".jpeg", ".png", ".webp"].includes(ext)) return ext
  return ".jpg"
}

const saveUploadBufferToProductFolder = async (slug, file) => {
  if (!file || !file.buffer) return null
  const destDir = path.join(__dirname, "public", "uploads", "products", String(slug || "producto"))
  fs.mkdirSync(destDir, { recursive: true })
  const ext = safeImageExtFromName(file.originalname)
  const filename = `img-${Date.now()}-${crypto.randomBytes(6).toString("hex")}${ext}`
  const diskPath = path.join(destDir, filename)
  await fs.promises.writeFile(diskPath, file.buffer)
  return `/uploads/products/${String(slug || "producto")}/${filename}`
}

const saveUploadBufferToSectionFolder = async (slug, file) => {
  if (!file || !file.buffer) return null
  const destDir = path.join(__dirname, "public", "uploads", "sections", String(slug || "section"))
  fs.mkdirSync(destDir, { recursive: true })
  const originalExt = path.extname(file.originalname).toLowerCase()
  const filename = `banner-${Date.now()}-${crypto.randomBytes(6).toString("hex")}${originalExt}`
  const diskPath = path.join(destDir, filename)
  await fs.promises.writeFile(diskPath, file.buffer)
  return `/uploads/sections/${String(slug || "section")}/${filename}`
}

const saveUploadBufferToBannersFolder = async (identifier, file) => {
  if (!file || !file.buffer) return null
  const destDir = path.join(__dirname, "public", "uploads", "banners")
  fs.mkdirSync(destDir, { recursive: true })
  const originalExt = path.extname(file.originalname).toLowerCase()
  const filename = `${identifier}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}${originalExt}`
  const diskPath = path.join(destDir, filename)
  await fs.promises.writeFile(diskPath, file.buffer)
  return `/uploads/banners/${filename}`
}

app.use(compression()) // Compresión Gzip para todas las respuestas
app.set("view engine", "ejs")
app.set("views", path.join(__dirname, "views"))
app.set("view cache", false) // Deshabilitado para ver cambios en tiempo real
app.use(express.json())
app.use(express.urlencoded({ extended: true }))
app.use(cookieParser())
app.use(express.static(path.join(__dirname, "public"), {
  maxAge: '1d' // Cachear archivos estáticos por 1 día
}))

app.use(checkUser)
app.use((req, res, next) => {
  res.locals.currentPath = req.path
  next()
})

// Cache para las secciones dinámicas (5 minutos)
let cachedSections = null
let lastCacheUpdate = 0
let cachedBanners = null
let lastBannersUpdate = 0
const CACHE_DURATION = 5 * 60 * 1000 

const clearSectionsCache = () => {
  cachedSections = null
  lastCacheUpdate = 0
}

const clearBannersCache = () => {
  cachedBanners = null
  lastBannersUpdate = 0
}

app.use(async (req, res, next) => {
  if (req.path.startsWith("/css") || req.path.startsWith("/js") || req.path.startsWith("/img") || req.path.startsWith("/uploads")) return next()
  
  try {
    const now = Date.now()
    if (!cachedSections || (now - lastCacheUpdate) > CACHE_DURATION) {
      cachedSections = await Topic.find({ active: true }).sort({ createdAt: -1 }).lean()
      lastCacheUpdate = now
    }
    res.locals.dynamicSections = cachedSections

    if (!cachedBanners || (now - lastBannersUpdate) > CACHE_DURATION) {
      const banners = await Banner.find().lean()
      cachedBanners = {}
      banners.forEach(b => {
        cachedBanners[b.identifier] = b
      })
      lastBannersUpdate = now
    }
    res.locals.banners = cachedBanners
  } catch (err) {
    res.locals.dynamicSections = cachedSections || []
    res.locals.banners = cachedBanners || {}
  }
  next()
})

const startServer = () => {
  app.listen(PORT, () => {
    console.log(`Servidor escuchando en http://localhost:${PORT}`)
  })
}

app.get("/", (req, res) => res.render("index"))
app.get("/iphones", (req, res) => res.render("index"))
app.get("/accesorios", (req, res) => res.render("index"))
app.get("/iphone-pro", (req, res) => res.render("Iphone-pro/index"))
app.get("/iphone-pro-max", (req, res) => res.render("iphone-Pro-Max/index"))

const SEED_PRODUCTS = [
  {
    slug: "iphone-14-pro",
    name: "iPhone 14 Pro",
    series: "iPhone Pro",
    price: "Consultar",
    startingAt: 289,
    rating: 4.8,
    reviewCount: 74,
    description:
      "Potencia pro con chip A16 Bionic, cámara de 48 MP y una experiencia premium para foto y video.",
    images: ["/img/14pro.png"],
    highlights: ["A16 Bionic", "Cámara 48 MP Pro", "MagSafe"],
    offers: [
      {
        code: "LYC095511",
        condition: "Buen estado",
        storage: "128GB",
        carrier: "AT&T",
        model: "A2650",
        color: "Morado",
        colorHex: "#6d28d9",
        location: "San Salvador, SV",
        warranty: "Garantía 30 días",
        price: 299,
        verified: true,
        sellerName: "El recurso celular",
        sellerType: "Empresa",
        sellerRating: 5,
        sellerReviews: 8003
      },
      {
        code: "LYC128440",
        condition: "Como nuevo",
        storage: "256GB",
        carrier: "Liberado",
        model: "A2650",
        color: "Negro",
        colorHex: "#111827",
        location: "Santa Tecla, SV",
        warranty: "Garantía 30 días",
        price: 339,
        verified: true,
        sellerName: "Buxxo Store",
        sellerType: "Empresa",
        sellerRating: 4.9,
        sellerReviews: 512
      },
      {
        code: "LYC204177",
        condition: "Excelente",
        storage: "128GB",
        carrier: "Liberado",
        model: "A2650",
        color: "Plata",
        colorHex: "#d1d5db",
        location: "Soyapango, SV",
        warranty: "Garantía 30 días",
        price: 309,
        verified: true,
        sellerName: "Buxxo Store",
        sellerType: "Empresa",
        sellerRating: 4.9,
        sellerReviews: 512
      }
    ],
    specs: [
      { label: "Chip", value: "A16 Bionic" },
      { label: "Cámara", value: "48MP Pro" },
      { label: "Carga", value: "MagSafe" }
    ]
  },
  {
    slug: "iphone-15-pro",
    name: "iPhone 15 Pro",
    series: "iPhone Pro",
    price: "Consultar",
    startingAt: 459,
    rating: 4.9,
    reviewCount: 58,
    description:
      "Diseño pro con titanio, USB‑C y rendimiento A17 Pro para flujos exigentes y creación de contenido.",
    images: ["/img/15pro.png"],
    highlights: ["A17 Pro", "USB‑C", "Video Pro"],
    offers: [
      {
        code: "TIT140522",
        condition: "Buen estado",
        storage: "128GB",
        carrier: "Liberado",
        model: "A2848",
        color: "Titanio natural",
        colorHex: "#9ca3af",
        location: "San Salvador, SV",
        warranty: "Garantía 30 días",
        price: 479,
        verified: true,
        sellerName: "Buxxo Store",
        sellerType: "Empresa",
        sellerRating: 4.9,
        sellerReviews: 1104
      },
      {
        code: "TIT141003",
        condition: "Como nuevo",
        storage: "256GB",
        carrier: "Liberado",
        model: "A2848",
        color: "Negro",
        colorHex: "#111827",
        location: "Antiguo Cuscatlán, SV",
        warranty: "Garantía 30 días",
        price: 529,
        verified: true,
        sellerName: "Buxxo Store",
        sellerType: "Empresa",
        sellerRating: 4.9,
        sellerReviews: 1104
      },
      {
        code: "TIT141889",
        condition: "Excelente",
        storage: "128GB",
        carrier: "Liberado",
        model: "A2848",
        color: "Azul",
        colorHex: "#2563eb",
        location: "Santa Ana, SV",
        warranty: "Garantía 30 días",
        price: 499,
        verified: true,
        sellerName: "Buxxo Store",
        sellerType: "Empresa",
        sellerRating: 4.9,
        sellerReviews: 1104
      }
    ],
    specs: [
      { label: "Chip", value: "A17 Pro" },
      { label: "Puerto", value: "USB‑C" },
      { label: "Video", value: "Modo Pro" }
    ]
  },
  {
    slug: "iphone-16-pro",
    name: "iPhone 16 Pro",
    series: "iPhone Pro",
    price: "Consultar",
    startingAt: 699,
    rating: 5,
    reviewCount: 21,
    description:
      "Una nueva generación pro con A18 Pro, mejoras de teleobjetivo y funciones de IA en cámara.",
    images: ["/img/16pro.png"],
    highlights: ["A18 Pro", "Teleobjetivo mejorado", "IA en cámara"],
    offers: [
      {
        code: "A18P-90121",
        condition: "Nuevo",
        storage: "256GB",
        carrier: "Liberado",
        model: "A3XXX",
        color: "Negro",
        colorHex: "#111827",
        location: "San Salvador, SV",
        warranty: "Garantía 30 días",
        price: 749,
        verified: true,
        sellerName: "Buxxo Store",
        sellerType: "Empresa",
        sellerRating: 5,
        sellerReviews: 221
      },
      {
        code: "A18P-90122",
        condition: "Nuevo",
        storage: "128GB",
        carrier: "Liberado",
        model: "A3XXX",
        color: "Plata",
        colorHex: "#d1d5db",
        location: "Santa Tecla, SV",
        warranty: "Garantía 30 días",
        price: 699,
        verified: true,
        sellerName: "Buxxo Store",
        sellerType: "Empresa",
        sellerRating: 5,
        sellerReviews: 221
      },
      {
        code: "A18P-90123",
        condition: "Nuevo",
        storage: "512GB",
        carrier: "Liberado",
        model: "A3XXX",
        color: "Azul",
        colorHex: "#2563eb",
        location: "San Miguel, SV",
        warranty: "Garantía 30 días",
        price: 849,
        verified: true,
        sellerName: "Buxxo Store",
        sellerType: "Empresa",
        sellerRating: 5,
        sellerReviews: 221
      }
    ],
    specs: [
      { label: "Chip", value: "A18 Pro" },
      { label: "Cámara", value: "Teleobjetivo mejorado" },
      { label: "IA", value: "Procesado en cámara" }
    ]
  },
  {
    slug: "iphone-14-pro-max",
    name: "iPhone 14 Pro Max",
    series: "iPhone Pro Max",
    price: "Consultar",
    startingAt: 339,
    rating: 4.8,
    reviewCount: 63,
    description:
      "Pantalla grande, batería pro y cámara de 48 MP para un desempeño completo en todo el día.",
    images: ["/img/14 pro max.png"],
    highlights: ["A16 Bionic", "Cámara 48 MP Pro", "Batería Pro"],
    offers: [
      {
        code: "PMX-33210",
        condition: "Buen estado",
        storage: "128GB",
        carrier: "AT&T",
        model: "A2651",
        color: "Morado",
        colorHex: "#6d28d9",
        location: "San Salvador, SV",
        warranty: "Garantía 30 días",
        price: 359,
        verified: true,
        sellerName: "El recurso celular",
        sellerType: "Empresa",
        sellerRating: 5,
        sellerReviews: 8003
      },
      {
        code: "PMX-33211",
        condition: "Como nuevo",
        storage: "256GB",
        carrier: "Liberado",
        model: "A2651",
        color: "Negro",
        colorHex: "#111827",
        location: "Santa Tecla, SV",
        warranty: "Garantía 30 días",
        price: 399,
        verified: true,
        sellerName: "Buxxo Store",
        sellerType: "Empresa",
        sellerRating: 4.9,
        sellerReviews: 512
      },
      {
        code: "PMX-33212",
        condition: "Excelente",
        storage: "128GB",
        carrier: "Liberado",
        model: "A2651",
        color: "Plata",
        colorHex: "#d1d5db",
        location: "Sonsonate, SV",
        warranty: "Garantía 30 días",
        price: 369,
        verified: true,
        sellerName: "Buxxo Store",
        sellerType: "Empresa",
        sellerRating: 4.9,
        sellerReviews: 512
      }
    ],
    specs: [
      { label: "Chip", value: "A16 Bionic" },
      { label: "Cámara", value: "48MP Pro" },
      { label: "Batería", value: "Pro" }
    ]
  },
  {
    slug: "iphone-15-pro-max",
    name: "iPhone 15 Pro Max",
    series: "iPhone Pro Max",
    price: "Consultar",
    startingAt: 549,
    rating: 4.9,
    reviewCount: 44,
    description:
      "Pro Max con USB‑C, A17 Pro y zoom pro para capturas a distancia con gran detalle.",
    images: ["/img/15promax.png"],
    highlights: ["A17 Pro", "USB‑C", "Zoom Pro"],
    offers: [
      {
        code: "PMX-55190",
        condition: "Buen estado",
        storage: "256GB",
        carrier: "Liberado",
        model: "A2849",
        color: "Titanio natural",
        colorHex: "#9ca3af",
        location: "San Salvador, SV",
        warranty: "Garantía 30 días",
        price: 579,
        verified: true,
        sellerName: "Buxxo Store",
        sellerType: "Empresa",
        sellerRating: 4.9,
        sellerReviews: 1104
      },
      {
        code: "PMX-55191",
        condition: "Como nuevo",
        storage: "512GB",
        carrier: "Liberado",
        model: "A2849",
        color: "Negro",
        colorHex: "#111827",
        location: "Santa Ana, SV",
        warranty: "Garantía 30 días",
        price: 699,
        verified: true,
        sellerName: "Buxxo Store",
        sellerType: "Empresa",
        sellerRating: 4.9,
        sellerReviews: 1104
      },
      {
        code: "PMX-55192",
        condition: "Excelente",
        storage: "256GB",
        carrier: "Liberado",
        model: "A2849",
        color: "Azul",
        colorHex: "#2563eb",
        location: "San Miguel, SV",
        warranty: "Garantía 30 días",
        price: 619,
        verified: true,
        sellerName: "Buxxo Store",
        sellerType: "Empresa",
        sellerRating: 4.9,
        sellerReviews: 1104
      }
    ],
    specs: [
      { label: "Chip", value: "A17 Pro" },
      { label: "Puerto", value: "USB‑C" },
      { label: "Zoom", value: "Pro" }
    ]
  },
  {
    slug: "iphone-16-pro-max",
    name: "iPhone 16 Pro Max",
    series: "iPhone Pro Max",
    price: "Consultar",
    startingAt: 799,
    rating: 5,
    reviewCount: 18,
    description:
      "Pro Max con A18 Pro, mejoras de teleobjetivo e IA en cámara para resultados más rápidos y nítidos.",
    images: ["/img/iPhone 16 Pro.png"],
    highlights: ["A18 Pro", "Teleobjetivo mejorado", "IA en cámara"],
    offers: [
      {
        code: "PMX-A18-1201",
        condition: "Nuevo",
        storage: "256GB",
        carrier: "Liberado",
        model: "A3XXX",
        color: "Negro",
        colorHex: "#111827",
        location: "San Salvador, SV",
        warranty: "Garantía 30 días",
        price: 849,
        verified: true,
        sellerName: "Buxxo Store",
        sellerType: "Empresa",
        sellerRating: 5,
        sellerReviews: 221
      },
      {
        code: "PMX-A18-1202",
        condition: "Nuevo",
        storage: "512GB",
        carrier: "Liberado",
        model: "A3XXX",
        color: "Plata",
        colorHex: "#d1d5db",
        location: "Santa Tecla, SV",
        warranty: "Garantía 30 días",
        price: 949,
        verified: true,
        sellerName: "Buxxo Store",
        sellerType: "Empresa",
        sellerRating: 5,
        sellerReviews: 221
      },
      {
        code: "PMX-A18-1203",
        condition: "Nuevo",
        storage: "1TB",
        carrier: "Liberado",
        model: "A3XXX",
        color: "Azul",
        colorHex: "#2563eb",
        location: "San Miguel, SV",
        warranty: "Garantía 30 días",
        price: 1099,
        verified: true,
        sellerName: "Buxxo Store",
        sellerType: "Empresa",
        sellerRating: 5,
        sellerReviews: 221
      }
    ],
    specs: [
      { label: "Chip", value: "A18 Pro" },
      { label: "Cámara", value: "Teleobjetivo mejorado" },
      { label: "IA", value: "Procesado en cámara" }
    ]
  }
]

let PRODUCTS = [...SEED_PRODUCTS]

const slugifyProduct = (value) => String(value || "")
  .toLowerCase()
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/(^-|-$)/g, "")
  .trim()

let PRODUCT_BY_SLUG = {}
const rebuildProductIndex = () => {
  PRODUCT_BY_SLUG = PRODUCTS.reduce((acc, p) => {
    acc[p.slug] = p
    return acc
  }, {})
}
rebuildProductIndex()

const stripMongo = (p) => {
  if (!p) return p
  const copy = { ...p }
  delete copy._id
  delete copy.__v
  return copy
}

const mergeDbProductsIntoMemory = async () => {
  try {
    const dbProducts = await Product.find().lean()
    if (!Array.isArray(dbProducts) || !dbProducts.length) return
    const map = new Map()
    PRODUCTS.forEach((p) => map.set(p.slug, stripMongo(p)))
    dbProducts.forEach((p) => map.set(p.slug, stripMongo(p)))
    PRODUCTS = Array.from(map.values())
    rebuildProductIndex()
  } catch (err) {}
}

const getProductBySlug = async (slug) => {
  const key = String(slug || "")
  if (PRODUCT_BY_SLUG[key]) return PRODUCT_BY_SLUG[key]
  try {
    const dbProduct = await Product.findOne({ slug: key }).lean()
    if (!dbProduct) return null
    const normalized = stripMongo(dbProduct)
    PRODUCTS = PRODUCTS.filter((p) => p && p.slug !== normalized.slug)
    PRODUCTS.unshift(normalized)
    rebuildProductIndex()
    return PRODUCT_BY_SLUG[key] || normalized
  } catch (err) {}
  return null
}

const saveProductToDb = async (product) => {
  try {
    if (product && Array.isArray(product.offers)) {
      product.offers.forEach((o) => {
        if (!o) return
        if (!String(o.offerId || "").trim()) o.offerId = crypto.randomBytes(8).toString("hex")
        if (Array.isArray(o.images)) {
          const seen = new Set()
          o.images = o.images
            .filter(Boolean)
            .filter((u) => {
              const key = String(u || "")
              if (!key) return false
              if (seen.has(key)) return false
              seen.add(key)
              return true
            })
        }
        if (o.description) o.description = String(o.description || "").trim()
      })
    }
    const payload = stripMongo(product)
    await Product.updateOne({ slug: payload.slug }, { $set: payload }, { upsert: true })
  } catch (err) {}
}

const withErrorParam = (url, message) => {
  const base = String(url || "/")
  const msg = String(message || "").trim()
  if (!msg) return base
  const sep = base.includes("?") ? "&" : "?"
  return `${base}${sep}error=${encodeURIComponent(msg)}`
}

const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next)
}

const friendlyUploadErrorMessage = (err, fallback) => {
  const code = String(err?.code || "")
  if (code === "LIMIT_FILE_SIZE") return "La imagen es muy pesada (máximo 8MB)."
  if (code === "LIMIT_FILE_COUNT") return "Demasiadas imágenes. Reduce la cantidad e intenta de nuevo."
  if (code === "LIMIT_UNEXPECTED_FILE") return "Campo de imagen inválido. Intenta de nuevo."
  const msg = String(err?.message || "").trim()
  if (msg) return msg
  return String(fallback || "No se pudo procesar la imagen.")
}

const uniqBy = (items, keyFn) => {
  const list = Array.isArray(items) ? items : []
  const seen = new Set()
  const out = []
  for (const item of list) {
    const key = String(keyFn(item) || "")
    if (!key) continue
    if (seen.has(key)) continue
    seen.add(key)
    out.push(item)
  }
  return out
}

const fileSignature = (file) => {
  const f = file || {}
  const name = String(f.originalname || "").trim().toLowerCase()
  const size = Number.isFinite(Number(f.size)) ? Number(f.size) : (f.buffer ? f.buffer.length : 0)
  return `${name}|${size}`
}

const uniqFiles = (files) => uniqBy(files, fileSignature)

const uniqStrings = (items) => uniqBy(items, (v) => String(v || ""))

const offerSignature = (o) => {
  const offer = o || {}
  const price = Number.isFinite(Number(offer.price)) ? Math.round(Number(offer.price)) : ""
  const battery = (offer.batteryHealth === 0 || offer.batteryHealth) ? Math.round(Number(offer.batteryHealth)) : ""
  return [
    String(offer.condition || "").trim().toLowerCase(),
    String(offer.storage || "").trim().toLowerCase(),
    String(offer.color || "").trim().toLowerCase(),
    String(price),
    String(battery)
  ].join("|")
}

mongoose
  .connect(process.env.MONGO_URI || "mongodb://localhost:27017/buxxo")
  .then(async () => {
    console.log("Conectado a MongoDB")
    await mergeDbProductsIntoMemory()
    startServer()
  })
  .catch((err) => {
    console.error("Error conectando a MongoDB:", err.message)
    startServer()
  })

app.get("/producto/:slug", async (req, res) => {
  const product = await getProductBySlug(req.params.slug)
  if (!product) return res.status(404).redirect("/iphone-pro")
  return res.render("product/index", { product })
})
app.get("/admin", protect, requireAdmin, (req, res) => {
  return Topic.find().sort({ createdAt: -1 }).lean()
    .then((sections) => res.render("admin/index", { sections }))
    .catch(() => res.render("admin/index", { sections: [] }))
})
app.get("/admin/productos", protect, requireAdmin, (req, res) => {
  const serie = String(req.query?.serie || "todos")
  let products = PRODUCTS.filter((p) => !String(p?.sectionSlug || "").trim())
  let title = "Todos los modelos"
  const error = String(req.query?.error || "")

  if (serie === "pro") {
    products = PRODUCTS.filter(p => p.series === "iPhone Pro")
    title = "iPhone Pro"
  } else if (serie === "pro-max") {
    products = PRODUCTS.filter(p => p.series === "iPhone Pro Max")
    title = "iPhone Pro Max"
  }

  return res.render("admin/products", { serie, title, products, error })
})

app.get("/admin/sections/:slug/admin", protect, requireAdmin, async (req, res) => {
  const section = await Topic.findOne({ slug: String(req.params.slug || "") }).lean()
  if (!section) return res.redirect("/admin")
  const products = PRODUCTS.filter((p) => String(p?.sectionSlug || "") === String(section.slug || ""))
  const error = String(req.query?.error || "")
  return res.render("admin/products", {
    serie: "",
    title: `Administración de ${section.title}`,
    products,
    error,
    mode: "section",
    section
  })
})

app.post(
  "/admin/sections/:slug/productos/create",
  protect,
  requireAdmin,
  uploadCreate.fields([
    { name: "cover", maxCount: 1 },
    { name: "images", maxCount: 12 }
  ]),
  asyncHandler(async (req, res) => {
    const section = await Topic.findOne({ slug: String(req.params.slug || "") }).lean()
    if (!section) return res.status(404).redirect("/admin")

    const name = String(req.body?.name || "").trim()
    if (!name) return res.status(400).redirect(withErrorParam(`/admin/sections/${section.slug}/admin`, "Falta el nombre"))

    const series = String(req.body?.series || section.title || "Modelo").trim() || section.title || "Modelo"
    const brand = String(req.body?.brand || "").trim()
    const priceText = String(req.body?.price || "Consultar").trim() || "Consultar"
    const startingAt = Number(req.body?.startingAt)
    const rating = Number(req.body?.rating)
    const reviewCount = Number(req.body?.reviewCount)

    const estado = String(req.body?.estado || "").trim()
    const storage = String(req.body?.storage || "").trim()
    const color = String(req.body?.color || "").trim()
    const colorHex = String(req.body?.colorHex || "").trim()
    const sellerRating = Number(req.body?.sellerRating || 5)
    const descripcion = String(req.body?.descripcion || "").trim()
    const offerPrice = Number(req.body?.offerPrice)
    const batteryHealth = req.body?.batteryHealth ? Number(req.body.batteryHealth) : null

    // Validación condicional según el modelo
    if (section.adminModel === 'celular') {
      if (!estado || !storage || !color || !descripcion || !Number.isFinite(offerPrice) || batteryHealth === null) {
        return res.status(400).redirect(withErrorParam(`/admin/sections/${section.slug}/admin`, "Completa todos los campos requeridos para celular"))
      }
    } else {
      if (!estado || !descripcion || !Number.isFinite(offerPrice)) {
        return res.status(400).redirect(withErrorParam(`/admin/sections/${section.slug}/admin`, "Completa todos los campos requeridos"))
      }
    }

    const slugInput = String(req.body?.slug || "").trim()
    const slugCandidate = slugifyProduct(slugInput || name)
    if (!slugCandidate) return res.status(400).redirect(withErrorParam(`/admin/sections/${section.slug}/admin`, "Slug inválido"))
    if (PRODUCT_BY_SLUG[slugCandidate] || (await Product.exists({ slug: slugCandidate }))) {
      return res.status(400).redirect(withErrorParam(`/admin/productos/${slugCandidate}`, "Ese producto ya existe. No se puede duplicar."))
    }
    const slug = slugCandidate

    const files = req.files || {}
    const coverFile = Array.isArray(files.cover) ? files.cover[0] : null
    const rawImageFiles = Array.isArray(files.images) ? files.images : []

    if (!coverFile) {
      return res.status(400).redirect(withErrorParam(`/admin/sections/${section.slug}/admin`, "Falta la foto de portada"))
    }

    const coverUrl = await saveUploadBufferToProductFolder(slug, coverFile)
    const coverSig = fileSignature(coverFile)
    const imageFiles = uniqFiles(rawImageFiles).filter((f) => fileSignature(f) !== coverSig)
    const imageUrls = await Promise.all(imageFiles.map((f) => saveUploadBufferToProductFolder(slug, f)))

    const offerImages = uniqStrings([coverUrl, ...imageUrls].filter(Boolean))
    const product = {
      slug,
      name,
      series,
      brand,
      sectionSlug: section.slug,
      price: priceText,
      startingAt: Number.isFinite(startingAt) ? Math.max(0, Math.round(startingAt)) : 0,
      rating: Number.isFinite(rating) ? Math.max(0, Math.min(5, Math.round(rating * 10) / 10)) : 0,
      reviewCount: Number.isFinite(reviewCount) ? Math.max(0, Math.round(reviewCount)) : 0,
      description: descripcion,
      images: uniqStrings([coverUrl, ...imageUrls].filter(Boolean)),
      highlights: [],
      offers: [
        {
          offerId: crypto.randomBytes(8).toString("hex"),
          code: String(req.body?.code || "").trim() || `ADM${Date.now()}`,
          condition: estado,
          storage,
          color,
          description: descripcion,
          images: offerImages,
          batteryHealth: Number.isFinite(batteryHealth) ? Math.max(0, Math.min(100, Math.round(batteryHealth))) : null,
          price: Math.max(0, Math.round(offerPrice)),
          verified: true
        }
      ],
      specs: []
    }

    PRODUCTS = PRODUCTS.filter((p) => p && p.slug !== product.slug)
    PRODUCTS.unshift(product)
    rebuildProductIndex()
    await saveProductToDb(product)

    return res.redirect(`/admin/productos/${product.slug}`)
  }),
  (err, req, res, next) => {
    const slug = String(req.params?.slug || "")
    const msg = friendlyUploadErrorMessage(err, "No se pudo agregar el producto")
    return res.status(400).redirect(withErrorParam(`/admin/sections/${slug}/admin`, msg))
  }
)
app.post(
  "/admin/productos/create",
  protect,
  requireAdmin,
  uploadCreate.fields([
    { name: "cover", maxCount: 1 },
    { name: "images", maxCount: 12 }
  ]),
  asyncHandler(async (req, res) => {
    const name = String(req.body?.name || "").trim()
    if (!name) return res.status(400).redirect(withErrorParam("/admin/productos?serie=todos", "Falta el nombre"))

    const series = String(req.body?.series || "iPhone Pro").trim() || "iPhone Pro"
    const brand = String(req.body?.brand || "").trim()
    const priceText = String(req.body?.price || "Consultar").trim() || "Consultar"
    const startingAt = Number(req.body?.startingAt)
    const rating = Number(req.body?.rating)
    const reviewCount = Number(req.body?.reviewCount)

    const estado = String(req.body?.estado || "").trim()
    const storage = String(req.body?.storage || "").trim()
    const color = String(req.body?.color || "").trim()
    const descripcion = String(req.body?.descripcion || "").trim()
    const offerPrice = Number(req.body?.offerPrice)
    const batteryHealthRaw = req.body?.batteryHealth ? Number(req.body.batteryHealth) : null

    if (!estado || !descripcion || !Number.isFinite(offerPrice)) {
      return res.status(400).redirect(withErrorParam("/admin/productos?serie=todos", "Completa los campos requeridos"))
    }

    const batteryHealth = batteryHealthRaw !== null ? Math.max(0, Math.min(100, Math.round(batteryHealthRaw))) : null

    const slugInput = String(req.body?.slug || "").trim()
    const slugCandidate = slugifyProduct(slugInput || name)
    if (!slugCandidate) return res.status(400).redirect(withErrorParam("/admin/productos?serie=todos", "Slug inválido"))
    if (PRODUCT_BY_SLUG[slugCandidate] || (await Product.exists({ slug: slugCandidate }))) {
      return res.status(400).redirect(withErrorParam(`/admin/productos/${slugCandidate}`, "Ese producto ya existe. No se puede duplicar."))
    }
    const slug = slugCandidate

    const files = req.files || {}
    const coverFile = Array.isArray(files.cover) ? files.cover[0] : null
    const rawImageFiles = Array.isArray(files.images) ? files.images : []

    if (!coverFile) {
      return res.status(400).redirect(withErrorParam("/admin/productos?serie=todos", "Falta la foto de portada"))
    }

    const coverUrl = await saveUploadBufferToProductFolder(slug, coverFile)
    const coverSig = fileSignature(coverFile)
    const imageFiles = uniqFiles(rawImageFiles).filter((f) => fileSignature(f) !== coverSig)
    const imageUrls = await Promise.all(imageFiles.map((f) => saveUploadBufferToProductFolder(slug, f)))

    const offerImages = uniqStrings([coverUrl, ...imageUrls].filter(Boolean))
    const product = {
      slug,
      name,
      series,
      brand,
      price: priceText,
      startingAt: Number.isFinite(startingAt) ? Math.max(0, Math.round(startingAt)) : 0,
      rating: Number.isFinite(rating) ? Math.max(0, Math.min(5, Math.round(rating * 10) / 10)) : 0,
      reviewCount: Number.isFinite(reviewCount) ? Math.max(0, Math.round(reviewCount)) : 0,
      description: descripcion,
      images: uniqStrings([coverUrl, ...imageUrls].filter(Boolean)),
      highlights: [],
      offers: [
        {
          offerId: crypto.randomBytes(8).toString("hex"),
          code: String(req.body?.code || "").trim() || `ADM${Date.now()}`,
          condition: estado,
          storage,
          color,
          description: descripcion,
          images: offerImages,
          batteryHealth,
          price: Math.max(0, Math.round(offerPrice)),
          verified: true
        }
      ],
      specs: []
    }

    PRODUCTS = PRODUCTS.filter((p) => p && p.slug !== product.slug)
    PRODUCTS.unshift(product)
    rebuildProductIndex()
    await saveProductToDb(product)

    return res.redirect(`/admin/productos/${product.slug}`)
  }),
  (err, req, res, next) => {
    const msg = friendlyUploadErrorMessage(err, "No se pudo agregar el producto")
    return res.status(400).redirect(withErrorParam("/admin/productos?serie=todos", msg))
  }
)
app.get("/admin/productos/:slug", protect, requireAdmin, async (req, res) => {
  const product = await getProductBySlug(req.params.slug)
  if (!product) return res.status(404).redirect("/admin/productos")
  const error = String(req.query?.error || "")
  const section = product.sectionSlug ? await Topic.findOne({ slug: product.sectionSlug }).lean() : null
  return res.render("admin/product", { product, error, section })
})
app.get("/admin/productos/:slug/quick-add", protect, requireAdmin, (req, res) => {
  return res.redirect(withErrorParam(`/admin/productos/${String(req.params.slug || "")}`, "Esa URL es solo para enviar el formulario"))
})
app.post(
  "/admin/productos/:slug/quick-add",
  protect,
  requireAdmin,
  upload.fields([
    { name: "cover", maxCount: 1 },
    { name: "images", maxCount: 10 }
  ]),
  asyncHandler(async (req, res) => {
    const product = await getProductBySlug(req.params.slug)
    if (!product) return res.status(404).redirect("/admin/productos")

    const estado = String(req.body?.estado || "").trim()
    const storage = String(req.body?.storage || "").trim()
    const carrier = String(req.body?.carrier || "").trim()
    const color = String(req.body?.color || "").trim()
    const colorHex = String(req.body?.colorHex || "").trim()
    const sellerRating = Number(req.body?.sellerRating || 5)
    const descripcion = String(req.body?.descripcion || "").trim()
    const offerPrice = Number(req.body?.offerPrice)
    const batteryHealthRaw = req.body?.batteryHealth ? Number(req.body.batteryHealth) : null

    // Buscamos la sección para saber qué validación aplicar
    const section = product.sectionSlug ? await Topic.findOne({ slug: product.sectionSlug }).lean() : null
    const adminModel = section ? section.adminModel : 'celular'

    if (adminModel === 'celular') {
      if (!estado || !storage || !color || !Number.isFinite(offerPrice) || batteryHealthRaw === null) {
        return res.status(400).redirect(withErrorParam(`/admin/productos/${product.slug}`, "Completa Estado, Almacenamiento, Color, Precio y Batería"))
      }
    } else {
      if (!estado || !Number.isFinite(offerPrice)) {
        return res.status(400).redirect(withErrorParam(`/admin/productos/${product.slug}`, "Completa todos los campos requeridos"))
      }
    }

    const batteryHealth = batteryHealthRaw !== null ? Math.max(0, Math.min(100, Math.round(batteryHealthRaw))) : null

    const files = req.files || {}
    const coverFile = Array.isArray(files.cover) ? files.cover[0] : null
    const rawImageFiles = Array.isArray(files.images) ? files.images : []
    const coverSig = coverFile ? fileSignature(coverFile) : ""
    const imageFiles = uniqFiles(rawImageFiles).filter((f) => !coverSig || fileSignature(f) !== coverSig)

    const coverUrl = await saveUploadBufferToProductFolder(product.slug, coverFile)
    const addedUrls = await Promise.all(imageFiles.map(f => saveUploadBufferToProductFolder(product.slug, f)))
    const offerImages = uniqStrings([coverUrl, ...addedUrls].filter(Boolean))
    if (!offerImages.length) {
      return res.status(400).redirect(withErrorParam(`/admin/productos/${product.slug}`, "Falta al menos una imagen para esta publicación"))
    }

    if (!descripcion) return res.status(400).redirect(withErrorParam(`/admin/productos/${product.slug}`, "Falta la descripción"))
    if (!product.description) product.description = descripcion

    const offer = {
      offerId: crypto.randomBytes(8).toString("hex"),
      code: String(req.body?.code || "").trim() || `ADM${Date.now()}`,
      condition: estado,
      storage,
      carrier,
      color,
      colorHex,
      sellerRating,
      description: descripcion,
      images: offerImages,
      batteryHealth,
      price: Math.max(0, Math.round(offerPrice)),
      verified: true
    }
    if (!Array.isArray(product.offers)) product.offers = []
    product.offers.unshift(offer)

    await saveProductToDb(product)
    return res.redirect(`/admin/productos/${product.slug}`)
  }),
  (err, req, res, next) => {
    const slug = String(req.params?.slug || "")
    const msg = friendlyUploadErrorMessage(err, "No se pudo agregar la oferta")
    return res.status(400).redirect(withErrorParam(`/admin/productos/${slug}`, msg))
  }
)
app.get("/admin/productos/:slug/cover-upload", protect, requireAdmin, (req, res) => {
  return res.redirect(withErrorParam(`/admin/productos/${String(req.params.slug || "")}`, "Esa URL es solo para enviar el formulario"))
})
app.post("/admin/productos/:slug/cover-upload", protect, requireAdmin, upload.single("cover"), async (req, res) => {
  const product = await getProductBySlug(req.params.slug)
  if (!product) return res.status(404).redirect("/admin/productos")
  const coverUrl = await saveUploadBufferToProductFolder(product.slug, req.file)
  if (!coverUrl) return res.redirect(`/admin/productos/${product.slug}`)
  if (!Array.isArray(product.images)) product.images = []
  const rest = product.images.filter((u) => u && u !== coverUrl)
  product.images = [coverUrl, ...rest]
  await saveProductToDb(product)
  return res.redirect(`/admin/productos/${product.slug}`)
})
app.get("/admin/productos/:slug/images-upload", protect, requireAdmin, (req, res) => {
  return res.redirect(withErrorParam(`/admin/productos/${String(req.params.slug || "")}`, "Esa URL es solo para enviar el formulario"))
})
app.post("/admin/productos/:slug/images-upload", protect, requireAdmin, upload.array("images", 10), async (req, res) => {
  const product = await getProductBySlug(req.params.slug)
  if (!product) return res.status(404).redirect("/admin/productos")

  const files = Array.isArray(req.files) ? req.files : []
  if (!Array.isArray(product.images)) product.images = []

  const cover = product.images[0] || ""
  const next = product.images.slice(1)
  const addedUrls = await Promise.all(files.map(f => saveUploadBufferToProductFolder(product.slug, f)))
  const merged = [...next, ...addedUrls].filter(Boolean)

  const seen = new Set()
  const unique = merged.filter((u) => {
    if (seen.has(u)) return false
    seen.add(u)
    return true
  })

  product.images = cover ? [cover, ...unique] : unique
  await saveProductToDb(product)
  return res.redirect(`/admin/productos/${product.slug}`)
})
app.post("/admin/productos/:slug/update", protect, requireAdmin, async (req, res) => {
  const product = await getProductBySlug(req.params.slug)
  if (!product) return res.status(404).redirect("/admin/productos")

  const name = String(req.body?.name || "").trim()
  const series = String(req.body?.series || "").trim()
  const brand = String(req.body?.brand || "").trim()
  const price = String(req.body?.price || "").trim()
  const startingAt = Number(req.body?.startingAt)
  const rating = Number(req.body?.rating)
  const reviewCount = Number(req.body?.reviewCount)

  if (name) product.name = name
  if (series) product.series = series
  if (brand !== undefined) product.brand = brand
  product.price = price || product.price
  if (Number.isFinite(startingAt)) product.startingAt = Math.max(0, Math.round(startingAt))
  if (Number.isFinite(rating)) product.rating = Math.max(0, Math.min(5, Math.round(rating * 10) / 10))
  if (Number.isFinite(reviewCount)) product.reviewCount = Math.max(0, Math.round(reviewCount))

  await saveProductToDb(product)
  return res.redirect(`/admin/productos/${product.slug}`)
})
app.post("/admin/productos/:slug/offers/add", protect, requireAdmin, async (req, res) => {
  const product = await getProductBySlug(req.params.slug)
  if (!product) return res.status(404).redirect("/admin/productos")

  const codeInput = String(req.body?.code || "").trim()
  const code = codeInput || `ADM${Date.now()}`

  const offer = {
    code,
    condition: String(req.body?.condition || "").trim(),
    storage: String(req.body?.storage || "").trim(),
    carrier: String(req.body?.carrier || "").trim(),
    model: String(req.body?.model || "").trim(),
    color: String(req.body?.color || "").trim(),
    colorHex: String(req.body?.colorHex || "").trim(),
    location: String(req.body?.location || "").trim(),
    warranty: String(req.body?.warranty || "").trim(),
    batteryHealth: Number.isFinite(Number(req.body?.batteryHealth))
      ? Math.max(0, Math.min(100, Math.round(Number(req.body?.batteryHealth))))
      : null,
    price: Number(req.body?.price) || 0,
    verified: Boolean(req.body?.verified),
    sellerName: String(req.body?.sellerName || "").trim(),
    sellerType: String(req.body?.sellerType || "").trim(),
    sellerRating: Number(req.body?.sellerRating) || 0,
    sellerReviews: Number(req.body?.sellerReviews) || 0
  }

  if (!Array.isArray(product.offers)) product.offers = []
  product.offers.unshift(offer)
  if (String(req.body?.descripcion || "").trim()) product.description = String(req.body?.descripcion || "").trim()
  await saveProductToDb(product)
  return res.redirect(`/admin/productos/${product.slug}`)
})
app.post("/admin/productos/:slug/offers/:idx/update", protect, requireAdmin, async (req, res) => {
  const product = await getProductBySlug(req.params.slug)
  if (!product) return res.status(404).redirect("/admin/productos")
  const idx = Number(req.params.idx)
  const offer = Array.isArray(product.offers) ? product.offers[idx] : null
  if (!offer) return res.status(404).redirect(`/admin/productos/${product.slug}`)

  const toStr = (v) => String(v || "").trim()
  const price = Number(req.body?.price)
  const batteryHealth = Number(req.body?.batteryHealth)
  const sellerRating = Number(req.body?.sellerRating)
  const sellerReviews = Number(req.body?.sellerReviews)

  if (toStr(req.body?.code)) offer.code = toStr(req.body?.code)
  offer.condition = toStr(req.body?.condition) || offer.condition
  offer.storage = toStr(req.body?.storage) || offer.storage
  offer.carrier = toStr(req.body?.carrier) || offer.carrier
  offer.model = toStr(req.body?.model) || offer.model
  offer.color = toStr(req.body?.color) || offer.color
  offer.colorHex = toStr(req.body?.colorHex) || offer.colorHex
  offer.location = toStr(req.body?.location) || offer.location
  offer.warranty = toStr(req.body?.warranty) || offer.warranty
  if (Number.isFinite(batteryHealth)) offer.batteryHealth = Math.max(0, Math.min(100, Math.round(batteryHealth)))
  if (Number.isFinite(price)) offer.price = Math.max(0, Math.round(price))
  offer.verified = Boolean(req.body?.verified)
  offer.sellerName = toStr(req.body?.sellerName) || offer.sellerName
  offer.sellerType = toStr(req.body?.sellerType) || offer.sellerType
  if (Number.isFinite(sellerRating)) offer.sellerRating = Math.max(0, Math.min(5, Math.round(sellerRating * 10) / 10))
  if (Number.isFinite(sellerReviews)) offer.sellerReviews = Math.max(0, Math.round(sellerReviews))

  await saveProductToDb(product)
  return res.redirect(`/admin/productos/${product.slug}`)
})
app.post("/admin/productos/:slug/offers/:idx/delete", protect, requireAdmin, async (req, res) => {
  const product = await getProductBySlug(req.params.slug)
  if (!product) return res.status(404).redirect("/admin/productos")
  const idx = Number(req.params.idx)
  if (Array.isArray(product.offers) && Number.isInteger(idx) && idx >= 0 && idx < product.offers.length) {
    product.offers.splice(idx, 1)
  }
  await saveProductToDb(product)
  return res.redirect(`/admin/productos/${product.slug}`)
})
app.get("/section/:slug", async (req, res) => {
  const section = await Topic.findOne({ slug: req.params.slug, active: true }).lean()
  if (!section) return res.status(404).redirect("/")
  const products = PRODUCTS.filter((p) => String(p?.sectionSlug || "") === String(section.slug || ""))
  section.products = products
  return res.render("topic/index", { section })
})

app.get("/auth/login", (req, res) => {
  res.render("auth/login", { googleClientId: process.env.GOOGLE_CLIENT_ID || "" })
})

app.get("/auth/register", (req, res) => {
  res.render("auth/register", { googleClientId: process.env.GOOGLE_CLIENT_ID || "" })
})

app.post("/auth/admin-login", async (req, res) => {
  try {
    const { email, password } = req.body || {}
    if (!email || !password) return res.status(400).json({ ok: false, message: "Datos incompletos" })
    if (String(email).toLowerCase().trim() !== ADMIN_EMAIL) {
      return res.status(401).json({ ok: false, message: "Credenciales incorrectas" })
    }

    const user = await User.findOne({ email: String(email).toLowerCase().trim() }).select("+password")
    if (!user) return res.status(401).json({ ok: false, message: "Credenciales incorrectas" })
    const ok = await user.matchPassword(String(password))
    if (!ok) return res.status(401).json({ ok: false, message: "Credenciales incorrectas" })

    setAuthCookie(res, user._id)
    return res.json({ ok: true, redirectTo: "/admin" })
  } catch (err) {
    console.error("Error admin login:", err)
    return res.status(400).json({ ok: false, message: "No se pudo iniciar sesión" })
  }
})

const slugify = (value) => String(value || "")
  .toLowerCase()
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/(^-|-$)/g, "")
  .trim()

app.post("/admin/sections", protect, upload.single("banner"), async (req, res) => {
  try {
    if (!req.user || req.user.email !== ADMIN_EMAIL) return res.status(403).redirect("/")
    const title = String(req.body?.title || "").trim()
    const adminModel = safeAdminModel(req.body?.adminModel)
    if (!title) return res.status(400).redirect("/admin")

    let baseSlug = slugify(title)
    if (!baseSlug) baseSlug = `section-${Date.now()}`

    let slug = baseSlug
    let i = 1
    while (await Topic.findOne({ slug }).lean()) {
      slug = `${baseSlug}-${i++}`
    }

    let bannerUrl = ""
    let bannerType = ""
    if (req.file) {
      bannerUrl = await saveUploadBufferToSectionFolder(slug, req.file)
      bannerType = req.file.mimetype.startsWith("video/") ? "video" : "image"
    }

    await Topic.create({ title, slug, adminModel, bannerUrl, bannerType, active: true })
    clearSectionsCache()
    return res.redirect("/admin")
  } catch (err) {
    console.error("Error creando sección:", err)
    return res.status(400).redirect("/admin")
  }
})

app.post("/admin/sections/:id/update", protect, upload.single("banner"), async (req, res) => {
  try {
    if (!req.user || req.user.email !== ADMIN_EMAIL) return res.status(403).redirect("/")
    const title = String(req.body?.title || "").trim()
    if (!title) return res.status(400).redirect("/admin")

    const section = await Topic.findById(req.params.id)
    if (!section) return res.redirect("/admin")

    const updateData = { title }
    if (req.file) {
      updateData.bannerUrl = await saveUploadBufferToSectionFolder(section.slug, req.file)
      updateData.bannerType = req.file.mimetype.startsWith("video/") ? "video" : "image"
    }

    await Topic.updateOne({ _id: req.params.id }, { $set: updateData })
    clearSectionsCache()
    return res.redirect("/admin")
  } catch (err) {
    console.error("Error actualizando sección:", err)
    return res.status(400).redirect("/admin")
  }
})

app.post("/admin/sections/:id/toggle", protect, async (req, res) => {
  try {
    if (!req.user || req.user.email !== ADMIN_EMAIL) return res.status(403).redirect("/")
    const section = await Topic.findById(req.params.id)
    if (!section) return res.redirect("/admin")
    section.active = !section.active
    await section.save()
    clearSectionsCache()
    return res.redirect("/admin")
  } catch (err) {
    console.error("Error pausando sección:", err)
    return res.status(400).redirect("/admin")
  }
})

app.post("/admin/sections/:id/delete", protect, async (req, res) => {
  try {
    if (!req.user || req.user.email !== ADMIN_EMAIL) return res.status(403).redirect("/")
    await Topic.deleteOne({ _id: req.params.id })
    clearSectionsCache()
    return res.redirect("/admin")
  } catch (err) {
    console.error("Error eliminando sección:", err)
    return res.status(400).redirect("/admin")
  }
})

app.post("/admin/banners/:identifier/update", protect, upload.single("media"), async (req, res) => {
  try {
    if (!req.user || req.user.email !== ADMIN_EMAIL) return res.status(403).json({ ok: false })
    
    const { identifier } = req.params
    const { title, url, buttonText } = req.body
    
    let banner = await Banner.findOne({ identifier })
    if (!banner) {
      banner = new Banner({ identifier })
    }
    
    if (title !== undefined) banner.title = title
    if (url !== undefined) banner.url = url
    if (buttonText !== undefined) banner.buttonText = buttonText
    
    if (req.file) {
      banner.mediaUrl = await saveUploadBufferToBannersFolder(identifier, req.file)
      banner.mediaType = req.file.mimetype.startsWith("video/") ? "video" : "image"
    }
    
    await banner.save()
    clearBannersCache()
    return res.redirect("/")
  } catch (err) {
    console.error("Error updating banner:", err)
    return res.status(400).redirect("/")
  }
})

const getErrorMessage = (err) => {
  if (err && err.code === 11000) return "El email ya está registrado"
  if (err && err.errors) return Object.values(err.errors).map(e => e.message).join(". ")
  if (err && err.message) return err.message
  return "Datos inválidos"
}

const setAuthCookie = (res, userId) => {
  const token = jwt.sign({ id: userId }, process.env.JWT_SECRET, { expiresIn: "7d" })
  res.cookie("jwt", token, {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    maxAge: 7 * 24 * 60 * 60 * 1000
  })
}

app.post("/auth/register", async (req, res) => {
  try {
    const { nombre, apellido, email, password } = req.body
    const name = [nombre, apellido].filter(Boolean).join(" ").trim()
    const user = await User.create({ name, email, password })
    setAuthCookie(res, user._id)
    return res.redirect("/")
  } catch (err) {
    console.error("Error registro:", err)
    return res.status(400).render("auth/register", {
      error: getErrorMessage(err),
      googleClientId: process.env.GOOGLE_CLIENT_ID || ""
    })
  }
})

app.post("/auth/google", async (req, res) => {
  try {
    const { credential } = req.body || {}
    if (!credential) return res.status(400).json({ ok: false, message: "Credencial inválida" })
    if (!process.env.GOOGLE_CLIENT_ID) return res.status(400).json({ ok: false, message: "Google no configurado" })

    const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID)
    const ticket = await client.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID
    })

    const payload = ticket.getPayload()
    const email = payload?.email
    const emailVerified = payload?.email_verified
    const name = payload?.name || payload?.given_name || "Usuario"

    if (!email || !emailVerified) {
      return res.status(400).json({ ok: false, message: "No se pudo verificar el email de Google" })
    }

    let user = await User.findOne({ email })
    if (!user) {
      const randomPassword = crypto.randomBytes(24).toString("hex")
      user = await User.create({ name, email, password: randomPassword })
    }

    setAuthCookie(res, user._id)
    return res.json({ ok: true, redirectTo: "/" })
  } catch (err) {
    console.error("Error Google:", err?.message || err)
    return res.status(400).json({ ok: false, message: "No se pudo iniciar sesión con Google" })
  }
})

app.post("/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body
    const user = await User.findOne({ email }).select("+password")
    if (!user) return res.status(401).render("auth/login", { error: "Credenciales incorrectas", googleClientId: process.env.GOOGLE_CLIENT_ID || "" })
    const ok = await user.matchPassword(password)
    if (!ok) return res.status(401).render("auth/login", { error: "Credenciales incorrectas", googleClientId: process.env.GOOGLE_CLIENT_ID || "" })
    setAuthCookie(res, user._id)
    return res.redirect("/")
  } catch (err) {
    console.error("Error login:", err)
    return res.status(400).render("auth/login", { error: getErrorMessage(err), googleClientId: process.env.GOOGLE_CLIENT_ID || "" })
  }
})

app.get("/auth/logout", (req, res) => {
  res.cookie("jwt", "", { httpOnly: true, expires: new Date(0), path: "/" })
  return res.redirect("/")
})
