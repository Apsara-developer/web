"use strict";

const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const QRCode = require("qrcode");
const PDFDocument = require("pdfkit");
const nodemailer = require("nodemailer");

const DATA_DIR = path.join(__dirname, "data");
const EVENTS_FILE = path.join(DATA_DIR, "events.json");
const SEAT_BOOKINGS_FILE = path.join(DATA_DIR, "seat-bookings.json");
const THEATRE_CONFIGS_FILE = path.join(DATA_DIR, "theatre-configs.json");

const RESERVATION_TTL_MS = 15 * 60 * 1000; // 15-minute temporary seat hold
const MAX_SEATS_PER_BOOKING = 8;

const CATEGORIES = {
    VIP:      { name: "VIP",      price: 2499, color: "#a855f7", rows: ["A", "B", "VB"],     description: "Front-row & Private VIP Boxes · VIP Lounge access" },
    Premium:  { name: "Premium",  price: 1499, color: "#eab308", rows: ["C", "D", "E", "F"], description: "Elevated center sightlines · Priority check-in" },
    Gold:     { name: "Gold",     price: 999,  color: "#f59e0b", rows: ["G", "H", "I", "J", "K", "L"], description: "Main floor & Lower Balcony acoustics" },
    Standard: { name: "Standard", price: 499,  color: "#10b981", rows: ["M", "N"],           description: "Upper Grand Balcony panoramic view" }
};

const ROW_CONFIG = [
    { row: "A",  category: "VIP",      seats: 14, tier: "floor" },
    { row: "B",  category: "VIP",      seats: 14, tier: "floor" },
    { row: "C",  category: "Premium",  seats: 16, tier: "floor" },
    { row: "D",  category: "Premium",  seats: 16, tier: "floor" },
    { row: "E",  category: "Premium",  seats: 16, tier: "floor" },
    { row: "F",  category: "Premium",  seats: 16, tier: "floor" },
    { row: "G",  category: "Gold",     seats: 16, tier: "floor" },
    { row: "H",  category: "Gold",     seats: 16, tier: "floor" },
    { row: "I",  category: "Gold",     seats: 16, tier: "floor" },
    { row: "J",  category: "Gold",     seats: 16, tier: "floor" },
    { row: "K",  category: "Gold",     seats: 18, tier: "balcony1" },
    { row: "L",  category: "Gold",     seats: 18, tier: "balcony1" },
    { row: "M",  category: "Standard", seats: 18, tier: "balcony2" },
    { row: "N",  category: "Standard", seats: 18, tier: "balcony2" },
    { row: "VB", category: "VIP",      seats: 12, tier: "vipbox" }
];

function buildSeatCatalog() {
    const seats = [];
    ROW_CONFIG.forEach((rc, rowIndex) => {
        const cat = CATEGORIES[rc.category];
        const half = rc.seats / 2;
        for (let num = 1; num <= rc.seats; num++) {
            seats.push({
                seatId: `${rc.row}${num}`,
                row: rc.row,
                rowIndex,
                number: num,
                tier: rc.tier,
                section: num <= half ? "Left" : "Right",
                category: cat.name,
                price: cat.price
            });
        }
    });
    return seats;
}

const SEAT_CATALOG = buildSeatCatalog();
const SEAT_MAP = new Map(SEAT_CATALOG.map(s => [s.seatId, s]));

let lockQueue = Promise.resolve();
function withSeatLock(fn) {
    const next = lockQueue.then(fn, fn);
    lockQueue = next.catch(() => {});
    return next;
}

function readJsonSafe(filePath, fallback) {
    try {
        if (!fs.existsSync(filePath)) return fallback;
        const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
        return parsed ?? fallback;
    } catch (_) {
        return fallback;
    }
}

function writeJsonAtomic(filePath, data) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
    fs.renameSync(tmp, filePath);
}

function readStore() {
    const raw = readJsonSafe(SEAT_BOOKINGS_FILE, null);
    const store = raw && typeof raw === "object"
        ? {
            reservations: Array.isArray(raw.reservations) ? raw.reservations : [],
            bookings: Array.isArray(raw.bookings) ? raw.bookings : [],
            auditLog: Array.isArray(raw.auditLog) ? raw.auditLog : []
        }
        : { reservations: [], bookings: [], auditLog: [] };

    const now = Date.now();
    const activeReservations = store.reservations.filter(r => r && new Date(r.expiresAt).getTime() > now);
    if (activeReservations.length !== store.reservations.length) {
        store.reservations = activeReservations;
        writeJsonAtomic(SEAT_BOOKINGS_FILE, store);
    }
    return store;
}

function writeStore(store) {
    writeJsonAtomic(SEAT_BOOKINGS_FILE, store);
}

function defaultStyleForCategory(category) {
    const cat = String(category || "").toLowerCase();
    if (/auto|car|motor|vehicle|mobility|ev\b/.test(cat)) return { theatreStyle: "arena360", stageTheme: "automotive" };
    if (/tech|summit|ai\b|software|digital|cyber|code|hack/.test(cat)) return { theatreStyle: "holographic", stageTheme: "tech" };
    if (/business|conference|annual|forum|symposium|exec/.test(cat)) return { theatreStyle: "convention", stageTheme: "business" };
    if (/art|workshop|lab|design|ux|craft|gallery/.test(cat)) return { theatreStyle: "art", stageTheme: "art" };
    if (/festival|cultural|carnival|fair|heritage|courtyard/.test(cat)) return { theatreStyle: "amphitheatre", stageTheme: "cultural" };
    return { theatreStyle: "royal", stageTheme: "music" };
}

function readTheatreOverrides() {
    const raw = readJsonSafe(THEATRE_CONFIGS_FILE, {});
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}

function resolveEventTheatreConfig(event) {
    const defaults = defaultStyleForCategory(event?.category);
    const overrides = readTheatreOverrides();
    const ov = overrides[String(event?.slug || "").toLowerCase()] || {};
    const prices = {
        VIP: Number(ov.categoryPrices?.VIP) > 0 ? Number(ov.categoryPrices.VIP) : CATEGORIES.VIP.price,
        Premium: Number(ov.categoryPrices?.Premium) > 0 ? Number(ov.categoryPrices.Premium) : CATEGORIES.Premium.price,
        Gold: Number(ov.categoryPrices?.Gold) > 0 ? Number(ov.categoryPrices.Gold) : CATEGORIES.Gold.price,
        Standard: Number(ov.categoryPrices?.Standard) > 0 ? Number(ov.categoryPrices.Standard) : CATEGORIES.Standard.price
    };
    return {
        theatreStyle: ov.theatreStyle || defaults.theatreStyle,
        stageTheme: ov.stageTheme || defaults.stageTheme,
        lightingMode: ov.lightingMode || "performance",
        customHeadline: ov.customHeadline || "",
        customTagline: ov.customTagline || "",
        categoryPrices: prices
    };
}

function getEventMeta(slug) {
    const target = String(slug || "").trim().toLowerCase();
    const events = readJsonSafe(EVENTS_FILE, []);
    const found = Array.isArray(events)
        ? events.find(e => String(e.slug || "").toLowerCase() === target)
        : null;
    if (found) return found;
    if (target === "bharadwaj-autograph") {
        return {
            id: "evt-bharadwaj-autograph-2027",
            slug: "bharadwaj-autograph",
            name: "Bharadwaj's Autograph",
            tagline: "The Symphony of Light",
            date: "Saturday, January 16, 2027",
            time: "5:30 PM – 12:00 AM IST",
            venue: "Vel's Vidhyalaya CBSE School",
            city: "Tenkasi, Tamil Nadu"
        };
    }
    return null;
}

function computeOccupiedSeats(store, eventSlug) {
    const occupied = new Map();
    for (const b of store.bookings) {
        if (b.eventSlug !== eventSlug) continue;
        // Confirmed seats are permanently booked; pending approval holds seats until admin decides
        if (b.bookingStatus === "CONFIRMED" || b.status === "Confirmed") {
            for (const sid of (b.seatIds || [])) occupied.set(sid, { status: "booked" });
        } else if (b.bookingStatus === "PENDING_APPROVAL") {
            for (const sid of (b.seatIds || [])) occupied.set(sid, { status: "reserved" });
        }
    }
    const now = Date.now();
    for (const r of store.reservations) {
        if (r.eventSlug === eventSlug && new Date(r.expiresAt).getTime() > now) {
            for (const sid of (r.seatIds || [])) {
                if (!occupied.has(sid)) occupied.set(sid, { status: "reserved", reservationId: r.reservationId });
            }
        }
    }
    return occupied;
}

function getAdminEmail() {
    return (process.env.ADMIN_EMAIL || "apsaragmr72@gmail.com").trim().toLowerCase();
}

function getBaseUrl(req) {
    if (process.env.APP_BASE_URL) return process.env.APP_BASE_URL.replace(/\/+$/, "");
    const proto = req.headers["x-forwarded-proto"] || req.protocol || "http";
    const host = req.headers["x-forwarded-host"] || req.get("host") || "localhost:5000";
    return `${proto}://${host}`;
}

function createMailTransporter() {
    const host = process.env.SMTP_HOST || "";
    const user = process.env.SMTP_USER || "";
    const pass = process.env.SMTP_PASS || "";
    if (!host || !user || !pass) return null;
    const port = Number(process.env.SMTP_PORT || 587);
    return nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass }
    });
}

async function sendEmailSafe({ to, subject, html, text }) {
    const transporter = createMailTransporter();
    if (!transporter) {
        console.warn(`[SEAT-BOOKING EMAIL SKIPPED] SMTP not configured. To=${to} Subject="${subject}"`);
        return { sent: false, reason: "SMTP_NOT_CONFIGURED" };
    }
    try {
        await transporter.sendMail({
            from: process.env.SMTP_FROM || process.env.SMTP_USER,
            to,
            subject,
            text,
            html
        });
        return { sent: true };
    } catch (err) {
        console.error(`[SEAT-BOOKING EMAIL ERROR] To=${to}:`, err.message);
        return { sent: false, reason: err.message };
    }
}

function buildUpiUri({ upiId, amount, bookingId, eventName }) {
    const params = new URLSearchParams({
        pa: upiId,
        pn: "Aram Events",
        am: Number(amount).toFixed(2),
        cu: "INR",
        tr: bookingId,
        tn: `${eventName} (${bookingId})`.slice(0, 80)
    });
    return `upi://pay?${params.toString()}`;
}

function createSeatBookingRouter({ requireLogin } = {}) {
    const router = express.Router();

    const requireAdmin = (req, res, next) => {
        const runAuth = requireLogin || ((_req, _res, n) => _res.status(401).json({ success: false, message: "Authentication required." }));
        runAuth(req, res, () => {
            const adminEmail = getAdminEmail();
            if (!req.user || String(req.user.email || "").trim().toLowerCase() !== adminEmail) {
                return res.status(403).json({
                    success: false,
                    message: `Admin access restricted to ${adminEmail}.`
                });
            }
            next();
        });
    };

    // 1. Seat Availability & Config (Universal for all published events)
    router.get("/api/seat-booking/config", (req, res) => {
        const slug = String(req.query?.slug || "bharadwaj-autograph").trim().toLowerCase();
        const event = getEventMeta(slug);
        if (!event) return res.status(404).json({ success: false, message: "Event not found." });

        const theatreConfig = resolveEventTheatreConfig(event);
        const store = readStore();
        const occupied = computeOccupiedSeats(store, slug);
        const categories = Object.values(CATEGORIES).map(c => ({
            ...c,
            price: theatreConfig.categoryPrices[c.name] || c.price
        }));
        const seats = SEAT_CATALOG.map(s => {
            const occ = occupied.get(s.seatId);
            return {
                ...s,
                price: theatreConfig.categoryPrices[s.category] || s.price,
                status: occ ? occ.status : "available"
            };
        });

        return res.json({
            success: true,
            upiConfigured: Boolean(process.env.UPI_ID),
            currency: "INR",
            currencySymbol: "₹",
            maxSeatsPerBooking: MAX_SEATS_PER_BOOKING,
            theatreConfig,
            event: {
                id: event.id, slug: event.slug, name: event.name, tagline: event.tagline,
                category: event.category || "Event", bannerImage: event.bannerImage || "",
                date: event.date, time: event.time, venue: event.venue, city: event.city
            },
            categories,
            rows: ROW_CONFIG,
            seats
        });
    });

    // Admin Theatre Configurator APIs
    router.get("/api/admin/theatre-config", requireAdmin, (req, res) => {
        const events = readJsonSafe(EVENTS_FILE, []);
        const list = (Array.isArray(events) ? events : []).map(ev => ({
            slug: ev.slug,
            name: ev.name,
            category: ev.category,
            theatreConfig: resolveEventTheatreConfig(ev)
        }));
        return res.json({ success: true, events: list });
    });

    router.post("/api/admin/theatre-config", requireAdmin, (req, res) => {
        try {
            const body = req.body || {};
            const slug = String(body.slug || "").trim().toLowerCase();
            const event = getEventMeta(slug);
            if (!event) return res.status(404).json({ success: false, message: "Event not found." });

            const allowedStyles = new Set(["royal", "arena360", "holographic", "amphitheatre", "art", "convention"]);
            const allowedThemes = new Set(["music", "tech", "business", "automotive", "art", "cultural"]);
            const allowedLights = new Set(["performance", "night", "daylight"]);

            const overrides = readTheatreOverrides();
            overrides[slug] = {
                theatreStyle: allowedStyles.has(body.theatreStyle) ? body.theatreStyle : defaultStyleForCategory(event.category).theatreStyle,
                stageTheme: allowedThemes.has(body.stageTheme) ? body.stageTheme : defaultStyleForCategory(event.category).stageTheme,
                lightingMode: allowedLights.has(body.lightingMode) ? body.lightingMode : "performance",
                customHeadline: String(body.customHeadline || "").trim().slice(0, 60),
                customTagline: String(body.customTagline || "").trim().slice(0, 80),
                categoryPrices: {
                    VIP: Math.max(100, Number(body.categoryPrices?.VIP) || CATEGORIES.VIP.price),
                    Premium: Math.max(100, Number(body.categoryPrices?.Premium) || CATEGORIES.Premium.price),
                    Gold: Math.max(100, Number(body.categoryPrices?.Gold) || CATEGORIES.Gold.price),
                    Standard: Math.max(100, Number(body.categoryPrices?.Standard) || CATEGORIES.Standard.price)
                },
                updatedBy: req.user.email,
                updatedAt: new Date().toISOString()
            };
            writeJsonAtomic(THEATRE_CONFIGS_FILE, overrides);
            return res.json({ success: true, theatreConfig: resolveEventTheatreConfig(event) });
        } catch (err) {
            console.error("THEATRE CONFIG SAVE ERROR:", err);
            return res.status(500).json({ success: false, message: "Unable to save theatre configuration." });
        }
    });

    // 2. Reserve Seats (Temporary Hold)
    router.post("/api/seat-booking/reserve", async (req, res) => {
        try {
            const body = req.body || {};
            const slug = String(body.eventSlug || "bharadwaj-autograph").trim().toLowerCase();
            const event = getEventMeta(slug);
            if (!event) return res.status(404).json({ success: false, message: "Event not found." });

            const rawSeats = Array.isArray(body.seatIds) ? body.seatIds : [];
            const seatIds = [...new Set(rawSeats.map(s => String(s || "").trim().toUpperCase()).filter(Boolean))];

            if (seatIds.length === 0 || seatIds.length > MAX_SEATS_PER_BOOKING) {
                return res.status(400).json({ success: false, message: `Select between 1 and ${MAX_SEATS_PER_BOOKING} seats.` });
            }
            for (const sid of seatIds) {
                if (!SEAT_MAP.has(sid)) return res.status(400).json({ success: false, message: `Invalid seat ID: ${sid}` });
            }

            const result = await withSeatLock(() => {
                const store = readStore();
                const occupied = computeOccupiedSeats(store, slug);
                const conflicts = seatIds.filter(sid => occupied.has(sid));
                if (conflicts.length > 0) return { conflict: true, conflicts };

                const tc = resolveEventTheatreConfig(event);
                const seatDetails = seatIds.map(sid => {
                    const base = SEAT_MAP.get(sid);
                    return { ...base, price: tc.categoryPrices[base.category] || base.price };
                });
                const totalAmount = seatDetails.reduce((sum, s) => sum + s.price, 0);
                const reservation = {
                    reservationId: "RES-" + crypto.randomUUID(),
                    eventSlug: slug,
                    eventName: event.name,
                    seatIds,
                    seatDetails,
                    totalAmount,
                    currency: "INR",
                    createdAt: new Date().toISOString(),
                    expiresAt: new Date(Date.now() + RESERVATION_TTL_MS).toISOString()
                };
                store.reservations.push(reservation);
                writeStore(store);
                return { conflict: false, reservation };
            });

            if (result.conflict) {
                return res.status(409).json({
                    success: false,
                    message: `Seat(s) ${result.conflicts.join(", ")} are already reserved or booked.`,
                    conflicts: result.conflicts
                });
            }
            return res.status(201).json({ success: true, reservation: result.reservation, event });
        } catch (err) {
            console.error("SEAT RESERVE ERROR:", err);
            return res.status(500).json({ success: false, message: "Unable to reserve seats." });
        }
    });

    // Get active reservation for Page 3 (Customer Details)
    router.get("/api/seat-booking/reservation/:reservationId", (req, res) => {
        const reservationId = String(req.params.reservationId || "").trim();
        const store = readStore();
        const reservation = store.reservations.find(r => r.reservationId === reservationId);
        if (!reservation) {
            return res.status(410).json({ success: false, message: "Seat hold expired or not found. Please select seats again." });
        }
        const event = getEventMeta(reservation.eventSlug);
        return res.json({ success: true, reservation, event });
    });

    router.post("/api/seat-booking/release", async (req, res) => {
        const reservationId = String(req.body?.reservationId || "").trim();
        if (!reservationId) return res.status(400).json({ success: false, message: "reservationId is required." });
        await withSeatLock(() => {
            const store = readStore();
            store.reservations = store.reservations.filter(r => r.reservationId !== reservationId);
            writeStore(store);
        });
        return res.json({ success: true });
    });

    // 3. Create Booking from Reservation (Page 3 -> Page 4)
    router.post("/api/seat-booking/create-booking", async (req, res) => {
        try {
            const body = req.body || {};
            const reservationId = String(body.reservationId || "").trim();
            const fullName = String(body.fullName || "").trim().slice(0, 100);
            const email = String(body.email || "").trim().toLowerCase().slice(0, 160);
            const phone = String(body.phone || "").trim().slice(0, 30);

            if (!reservationId) return res.status(400).json({ success: false, message: "reservationId is required." });
            if (fullName.length < 2) return res.status(400).json({ success: false, message: "Full name is required." });
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ success: false, message: "Valid email is required." });
            const digits = phone.replace(/\D/g, "");
            if (digits.length < 7 || digits.length > 15) return res.status(400).json({ success: false, message: "Valid phone number is required." });

            const outcome = await withSeatLock(() => {
                const store = readStore();
                const reservation = store.reservations.find(r => r.reservationId === reservationId);
                if (!reservation) {
                    return { errorStatus: 410, errorMessage: "Your seat hold has expired. Please select your seats again." };
                }

                // Server-side price calculation (never trust client)
                const event = getEventMeta(reservation.eventSlug);
                const tc = resolveEventTheatreConfig(event);
                const seatDetails = reservation.seatIds.map(sid => {
                    const base = SEAT_MAP.get(sid);
                    return base ? { ...base, price: tc.categoryPrices[base.category] || base.price } : null;
                }).filter(Boolean);
                const totalAmount = seatDetails.reduce((sum, s) => sum + s.price, 0);

                const bookingId = "ARAM-BK-" + crypto.randomBytes(3).toString("hex").toUpperCase();
                const booking = {
                    bookingId,
                    reservationId,
                    eventSlug: reservation.eventSlug,
                    eventName: reservation.eventName,
                    eventCategory: event ? (event.category || "Event") : "Event",
                    eventDate: event ? event.date : "",
                    eventTime: event ? event.time : "",
                    eventVenue: event ? [event.venue, event.city].filter(Boolean).join(", ") : "",
                    seatIds: reservation.seatIds,
                    seatDetails,
                    categories: [...new Set(seatDetails.map(s => s.category))],
                    quantity: reservation.seatIds.length,
                    totalAmount,
                    currency: "INR",
                    fullName,
                    email,
                    phone,
                    utr: null,
                    paymentSubmittedAt: null,
                    paymentStatus: "UNPAID",
                    bookingStatus: "AWAITING_PAYMENT",
                    createdAt: new Date().toISOString(),
                    expiresAt: new Date(Date.now() + 20 * 60 * 1000).toISOString()
                };

                // Extend reservation hold while customer pays
                reservation.expiresAt = booking.expiresAt;
                store.bookings.push(booking);
                writeStore(store);
                return { booking };
            });

            if (outcome.errorStatus) {
                return res.status(outcome.errorStatus).json({ success: false, message: outcome.errorMessage });
            }
            return res.status(201).json({ success: true, booking: outcome.booking });
        } catch (err) {
            console.error("CREATE BOOKING ERROR:", err);
            return res.status(500).json({ success: false, message: "Unable to create booking." });
        }
    });

    // 4. Dynamic UPI QR Payment Info (Page 4)
    router.get("/api/seat-booking/payment-info/:bookingId", async (req, res) => {
        try {
            const bookingId = String(req.params.bookingId || "").trim().toUpperCase();
            const store = readStore();
            const booking = store.bookings.find(b => b.bookingId === bookingId);
            if (!booking) return res.status(404).json({ success: false, message: "Booking not found." });

            const upiId = (process.env.UPI_ID || "").trim();
            if (!upiId) {
                return res.status(503).json({
                    success: false,
                    upiConfigured: false,
                    message: "Receiving UPI_ID is not configured on the server. Set UPI_ID in environment variables to generate the live payment QR."
                });
            }

            const upiUri = buildUpiUri({
                upiId,
                amount: booking.totalAmount,
                bookingId: booking.bookingId,
                eventName: booking.eventName
            });
            const qrDataUrl = await QRCode.toDataURL(upiUri, { width: 320, margin: 2, color: { dark: "#000000", light: "#ffffff" } });

            return res.json({
                success: true,
                upiConfigured: true,
                upiId,
                upiUri,
                qrDataUrl,
                booking: {
                    bookingId: booking.bookingId,
                    eventSlug: booking.eventSlug,
                    eventName: booking.eventName,
                    eventCategory: booking.eventCategory || "Event",
                    eventDate: booking.eventDate,
                    eventVenue: booking.eventVenue,
                    seatIds: booking.seatIds,
                    categories: booking.categories,
                    quantity: booking.quantity,
                    totalAmount: booking.totalAmount,
                    fullName: booking.fullName,
                    paymentStatus: booking.paymentStatus,
                    bookingStatus: booking.bookingStatus
                }
            });
        } catch (err) {
            console.error("UPI QR ERROR:", err);
            return res.status(500).json({ success: false, message: "Unable to generate UPI QR." });
        }
    });

    // 5. Customer UTR Submission (Page 4 -> Page 5)
    router.post("/api/seat-booking/submit-utr", async (req, res) => {
        try {
            const bookingId = String(req.body?.bookingId || "").trim().toUpperCase();
            const utr = String(req.body?.utr || "").trim().toUpperCase();

            if (!bookingId) return res.status(400).json({ success: false, message: "bookingId is required." });
            if (!/^[A-Z0-9]{8,30}$/.test(utr)) {
                return res.status(400).json({
                    success: false,
                    message: "Please enter a valid UPI Transaction ID / UTR (8–30 alphanumeric characters)."
                });
            }

            const outcome = await withSeatLock(() => {
                const store = readStore();
                const booking = store.bookings.find(b => b.bookingId === bookingId);
                if (!booking) return { errorStatus: 404, errorMessage: "Booking not found." };

                if (booking.bookingStatus === "CONFIRMED") {
                    return { errorStatus: 409, errorMessage: "This booking is already confirmed." };
                }
                if (booking.bookingStatus === "PENDING_APPROVAL") {
                    return { errorStatus: 409, errorMessage: "A UTR has already been submitted for this booking and is awaiting admin verification." };
                }

                // Prevent duplicate UTR across all bookings
                const dupUtr = store.bookings.find(b => b.utr && b.utr === utr && b.bookingId !== bookingId);
                if (dupUtr) {
                    return { errorStatus: 409, errorMessage: "This UPI Transaction ID / UTR has already been used for another booking." };
                }

                booking.utr = utr;
                booking.paymentSubmittedAt = new Date().toISOString();
                booking.paymentStatus = "PAYMENT_PENDING";
                booking.bookingStatus = "PENDING_APPROVAL";

                // Release temporary reservation object since booking itself now holds seats in PENDING_APPROVAL
                if (booking.reservationId) {
                    store.reservations = store.reservations.filter(r => r.reservationId !== booking.reservationId);
                }

                store.auditLog.push({
                    action: "UTR_SUBMITTED",
                    bookingId: booking.bookingId,
                    utr,
                    at: booking.paymentSubmittedAt
                });
                writeStore(store);
                return { booking };
            });

            if (outcome.errorStatus) {
                return res.status(outcome.errorStatus).json({ success: false, message: outcome.errorMessage });
            }

            const b = outcome.booking;
            const adminEmail = getAdminEmail();
            const dashboardUrl = `${getBaseUrl(req)}/admin-payments`;

            const mailRes = await sendEmailSafe({
                to: adminEmail,
                subject: `New Aram Events Payment Approval Request – ${b.bookingId}`,
                text: [
                    `New Payment Approval Request: ${b.bookingId}`,
                    `Customer: ${b.fullName} (${b.email}, ${b.phone})`,
                    `Event: ${b.eventName} (${b.eventDate})`,
                    `Seats: ${b.seatIds.join(", ")} (${b.categories.join(", ")})`,
                    `Total Amount: INR ${b.totalAmount}`,
                    `UPI Transaction ID / UTR: ${b.utr}`,
                    `Submitted At: ${b.paymentSubmittedAt}`,
                    `Admin Dashboard: ${dashboardUrl}`
                ].join("\n"),
                html: `
                    <h2>New Aram Events Payment Approval Request – ${b.bookingId}</h2>
                    <p>A customer has submitted a UPI payment reference. Please verify the funds in your UPI/bank account before approving.</p>
                    <table border="1" cellpadding="8" cellspacing="0" style="border-collapse:collapse;">
                        <tr><td><strong>Booking ID</strong></td><td>${b.bookingId}</td></tr>
                        <tr><td><strong>Customer</strong></td><td>${b.fullName}</td></tr>
                        <tr><td><strong>Email</strong></td><td>${b.email}</td></tr>
                        <tr><td><strong>Phone</strong></td><td>${b.phone}</td></tr>
                        <tr><td><strong>Event</strong></td><td>${b.eventName} (${b.eventDate})</td></tr>
                        <tr><td><strong>Selected Seats</strong></td><td>${b.seatIds.join(", ")}</td></tr>
                        <tr><td><strong>Categories</strong></td><td>${b.categories.join(", ")}</td></tr>
                        <tr><td><strong>Total Amount</strong></td><td>₹${b.totalAmount}</td></tr>
                        <tr><td><strong>UPI Transaction ID (UTR)</strong></td><td><strong>${b.utr}</strong></td></tr>
                        <tr><td><strong>Submitted At</strong></td><td>${b.paymentSubmittedAt}</td></tr>
                    </table>
                    <p style="margin-top:16px;"><a href="${dashboardUrl}">Open Protected Admin Dashboard →</a></p>
                `
            });

            return res.json({
                success: true,
                message: "Payment reference submitted! Awaiting administrator verification.",
                adminEmailNotified: mailRes.sent,
                booking: {
                    bookingId: b.bookingId,
                    paymentStatus: b.paymentStatus,
                    bookingStatus: b.bookingStatus,
                    utr: b.utr,
                    paymentSubmittedAt: b.paymentSubmittedAt
                }
            });
        } catch (err) {
            console.error("SUBMIT UTR ERROR:", err);
            return res.status(500).json({ success: false, message: "Unable to submit payment reference." });
        }
    });

    // 6. Customer Booking Status (Page 5)
    router.get("/api/seat-booking/status/:bookingId", (req, res) => {
        const bookingId = String(req.params.bookingId || "").trim().toUpperCase();
        const store = readStore();
        const b = store.bookings.find(item => item.bookingId === bookingId);
        if (!b) return res.status(404).json({ success: false, message: "Booking not found." });

        return res.json({
            success: true,
            booking: {
                bookingId: b.bookingId,
                eventSlug: b.eventSlug,
                eventName: b.eventName,
                eventCategory: b.eventCategory || "Event",
                eventDate: b.eventDate,
                eventVenue: b.eventVenue,
                seatIds: b.seatIds,
                categories: b.categories,
                quantity: b.quantity,
                totalAmount: b.totalAmount,
                fullName: b.fullName,
                email: b.email,
                phone: b.phone,
                utr: b.utr,
                paymentSubmittedAt: b.paymentSubmittedAt,
                paymentStatus: b.paymentStatus,
                bookingStatus: b.bookingStatus,
                rejectionReason: b.rejectionReason || null,
                ticketId: b.bookingStatus === "CONFIRMED" ? b.ticketId : null,
                approvedAt: b.approvedAt || null
            }
        });
    });

    // 7. Protected Admin Dashboard APIs (only ADMIN_EMAIL can access)
    router.get("/api/admin/seat-bookings", requireAdmin, (req, res) => {
        const store = readStore();
        const sortDesc = (a, b) => new Date(b.paymentSubmittedAt || b.createdAt) - new Date(a.paymentSubmittedAt || a.createdAt);
        const pending = store.bookings.filter(b => b.bookingStatus === "PENDING_APPROVAL").sort(sortDesc);
        const approved = store.bookings.filter(b => b.bookingStatus === "CONFIRMED").sort(sortDesc);
        const rejected = store.bookings.filter(b => b.bookingStatus === "REJECTED").sort(sortDesc);
        const history = [...store.bookings].sort(sortDesc);

        return res.json({
            success: true,
            adminEmail: req.user.email,
            pending,
            approved,
            rejected,
            history
        });
    });

    router.post("/api/admin/seat-bookings/:bookingId/approve", requireAdmin, async (req, res) => {
        try {
            const bookingId = String(req.params.bookingId || "").trim().toUpperCase();
            const outcome = await withSeatLock(() => {
                const store = readStore();
                const b = store.bookings.find(item => item.bookingId === bookingId);
                if (!b) return { errorStatus: 404, errorMessage: "Booking not found." };
                if (b.bookingStatus === "CONFIRMED") {
                    return { errorStatus: 409, errorMessage: "Booking is already approved and confirmed." };
                }
                if (b.bookingStatus !== "PENDING_APPROVAL") {
                    return { errorStatus: 400, errorMessage: `Cannot approve booking in status: ${b.bookingStatus}` };
                }

                // Ensure none of these seats were confirmed in another booking
                const confirmedSeats = new Set();
                for (const other of store.bookings) {
                    if (other.bookingId !== b.bookingId && other.eventSlug === b.eventSlug && other.bookingStatus === "CONFIRMED") {
                        for (const sid of (other.seatIds || [])) confirmedSeats.add(sid);
                    }
                }
                const conflict = b.seatIds.filter(sid => confirmedSeats.has(sid));
                if (conflict.length > 0) {
                    return { errorStatus: 409, errorMessage: `Seat(s) ${conflict.join(", ")} already confirmed in another booking.` };
                }

                const ticketId = "TKT-" + crypto.randomBytes(4).toString("hex").toUpperCase();
                const entrySecret = process.env.SESSION_SECRET || "aram-entry-verification-key";
                const entrySig = crypto.createHmac("sha256", entrySecret).update(`${b.bookingId}|${ticketId}`).digest("hex").slice(0, 16);
                const entryQrPayload = `ARAM-ENTRY|${b.bookingId}|${ticketId}|${entrySig}`;

                b.paymentStatus = "VERIFIED";
                b.bookingStatus = "CONFIRMED";
                b.approvedBy = req.user.email;
                b.approvedAt = new Date().toISOString();
                b.ticketId = ticketId;
                b.entryQrPayload = entryQrPayload;

                if (b.reservationId) {
                    store.reservations = store.reservations.filter(r => r.reservationId !== b.reservationId);
                }

                store.auditLog.push({
                    action: "PAYMENT_APPROVED",
                    bookingId: b.bookingId,
                    ticketId,
                    adminEmail: req.user.email,
                    at: b.approvedAt
                });
                writeStore(store);
                return { booking: b };
            });

            if (outcome.errorStatus) {
                return res.status(outcome.errorStatus).json({ success: false, message: outcome.errorMessage });
            }

            const b = outcome.booking;
            const confirmUrl = `${getBaseUrl(req)}/seat-confirmation?bookingId=${encodeURIComponent(b.bookingId)}`;
            const mailRes = await sendEmailSafe({
                to: b.email,
                subject: `Booking Confirmed! Your Aram Events Ticket – ${b.bookingId}`,
                text: `Hello ${b.fullName}, your payment (UTR: ${b.utr}) is VERIFIED. Booking ID: ${b.bookingId}, Ticket ID: ${b.ticketId}, Seats: ${b.seatIds.join(", ")}. Download your ticket: ${confirmUrl}`,
                html: `
                    <h2>Booking Confirmed! 🎉</h2>
                    <p>Hello <strong>${b.fullName}</strong>, your UPI payment has been verified.</p>
                    <ul>
                        <li><strong>Event:</strong> ${b.eventName} (${b.eventDate})</li>
                        <li><strong>Venue:</strong> ${b.eventVenue}</li>
                        <li><strong>Booking ID:</strong> ${b.bookingId}</li>
                        <li><strong>Ticket ID:</strong> ${b.ticketId}</li>
                        <li><strong>Seats:</strong> ${b.seatIds.join(", ")}</li>
                        <li><strong>Amount Paid:</strong> ₹${b.totalAmount} (VERIFIED)</li>
                    </ul>
                    <p><a href="${confirmUrl}">View &amp; Download Your PDF Ticket →</a></p>
                `
            });

            return res.json({ success: true, booking: b, customerEmailSent: mailRes.sent });
        } catch (err) {
            console.error("ADMIN APPROVE ERROR:", err);
            return res.status(500).json({ success: false, message: "Unable to approve booking." });
        }
    });

    router.post("/api/admin/seat-bookings/:bookingId/reject", requireAdmin, async (req, res) => {
        try {
            const bookingId = String(req.params.bookingId || "").trim().toUpperCase();
            const reason = String(req.body?.reason || "").trim().slice(0, 300);
            if (!reason) return res.status(400).json({ success: false, message: "Rejection reason is required." });

            const outcome = await withSeatLock(() => {
                const store = readStore();
                const b = store.bookings.find(item => item.bookingId === bookingId);
                if (!b) return { errorStatus: 404, errorMessage: "Booking not found." };
                if (b.bookingStatus === "CONFIRMED") {
                    return { errorStatus: 409, errorMessage: "Cannot reject an already confirmed booking." };
                }
                if (b.bookingStatus === "REJECTED") {
                    return { errorStatus: 409, errorMessage: "Booking is already rejected." };
                }

                b.paymentStatus = "REJECTED";
                b.bookingStatus = "REJECTED";
                b.rejectionReason = reason;
                b.rejectedBy = req.user.email;
                b.rejectedAt = new Date().toISOString();

                if (b.reservationId) {
                    store.reservations = store.reservations.filter(r => r.reservationId !== b.reservationId);
                }

                store.auditLog.push({
                    action: "PAYMENT_REJECTED",
                    bookingId: b.bookingId,
                    reason,
                    adminEmail: req.user.email,
                    at: b.rejectedAt
                });
                writeStore(store);
                return { booking: b };
            });

            if (outcome.errorStatus) {
                return res.status(outcome.errorStatus).json({ success: false, message: outcome.errorMessage });
            }

            const b = outcome.booking;
            const mailRes = await sendEmailSafe({
                to: b.email,
                subject: `Payment Verification Update – ${b.bookingId}`,
                text: `Hello ${b.fullName}, your payment verification for ${b.eventName} (${b.bookingId}) was rejected. Reason: ${reason}.`,
                html: `
                    <h2>Payment Verification Rejected</h2>
                    <p>Hello <strong>${b.fullName}</strong>,</p>
                    <p>Your payment reference for <strong>${b.eventName}</strong> (${b.bookingId}) could not be verified.</p>
                    <p><strong>Reason:</strong> ${reason}</p>
                    <p>Your selected seats have been released. If you believe this is an error, please contact ${getAdminEmail()}.</p>
                `
            });

            return res.json({ success: true, booking: b, customerEmailSent: mailRes.sent });
        } catch (err) {
            console.error("ADMIN REJECT ERROR:", err);
            return res.status(500).json({ success: false, message: "Unable to reject booking." });
        }
    });

    // 8. Protected Ticket Confirmation & PDF Download (Page 6)
    router.get("/api/seat-booking/ticket/:bookingId", async (req, res) => {
        const bookingId = String(req.params.bookingId || "").trim().toUpperCase();
        const store = readStore();
        const b = store.bookings.find(item => item.bookingId === bookingId);
        if (!b) return res.status(404).json({ success: false, message: "Booking not found." });

        if (b.bookingStatus !== "CONFIRMED" || b.paymentStatus !== "VERIFIED") {
            return res.status(403).json({
                success: false,
                message: "Ticket is locked until administrator verifies your payment.",
                bookingStatus: b.bookingStatus,
                paymentStatus: b.paymentStatus
            });
        }

        const entryQrDataUrl = await QRCode.toDataURL(b.entryQrPayload, { width: 260, margin: 2 });
        return res.json({
            success: true,
            ticket: {
                bookingId: b.bookingId,
                ticketId: b.ticketId,
                eventSlug: b.eventSlug,
                eventName: b.eventName,
                eventCategory: b.eventCategory || "Event",
                eventDate: b.eventDate,
                eventTime: b.eventTime,
                eventVenue: b.eventVenue,
                fullName: b.fullName,
                email: b.email,
                phone: b.phone,
                seatIds: b.seatIds,
                categories: b.categories,
                quantity: b.quantity,
                totalAmount: b.totalAmount,
                paymentStatus: b.paymentStatus,
                bookingStatus: b.bookingStatus,
                approvedAt: b.approvedAt,
                entryQrDataUrl
            }
        });
    });

    router.get("/api/seat-booking/ticket/:bookingId/pdf", async (req, res) => {
        try {
            const bookingId = String(req.params.bookingId || "").trim().toUpperCase();
            const store = readStore();
            const b = store.bookings.find(item => item.bookingId === bookingId);
            if (!b) return res.status(404).json({ success: false, message: "Booking not found." });

            if (b.bookingStatus !== "CONFIRMED" || b.paymentStatus !== "VERIFIED") {
                return res.status(403).json({
                    success: false,
                    message: "PDF ticket is only available after admin payment verification."
                });
            }

            const qrBuffer = await QRCode.toBuffer(b.entryQrPayload, { width: 180, margin: 1 });

            res.setHeader("Content-Type", "application/pdf");
            res.setHeader("Content-Disposition", `attachment; filename="Aram-Ticket-${b.bookingId}.pdf"`);

            const doc = new PDFDocument({ size: "A4", margin: 48 });
            doc.pipe(res);

            // Header Banner
            doc.rect(0, 0, doc.page.width, 115).fill("#13092b");
            doc.fillColor("#c084fc").fontSize(12).text("ARAM EVENTS · OFFICIAL DIGITAL PASS", 48, 30);
            doc.fillColor("#ffffff").fontSize(24).text(b.eventName, 48, 52);
            doc.fillColor("#67e8f9").fontSize(11).text(`${b.eventDate}  |  ${b.eventVenue}`, 48, 84);

            // Verification Pill
            doc.roundedRect(48, 138, 180, 26, 13).fill("#065f46");
            doc.fillColor("#ffffff").fontSize(10).text("PAYMENT STATUS: VERIFIED", 62, 146);

            // Details
            let y = 185;
            const rows = [
                ["Booking ID", b.bookingId],
                ["Unique Ticket ID", b.ticketId],
                ["Guest Name", b.fullName],
                ["Email / Phone", `${b.email} · ${b.phone}`],
                ["Selected Seats", b.seatIds.join(", ")],
                ["Ticket Category", b.categories.join(", ")],
                ["Total Paid", `INR ${Number(b.totalAmount).toLocaleString("en-IN")}`],
                ["UPI Ref (UTR)", b.utr || "—"]
            ];

            rows.forEach(([label, val]) => {
                doc.fillColor("#64748b").fontSize(10).text(label.toUpperCase(), 48, y);
                doc.fillColor("#0f172a").fontSize(12).text(String(val), 200, y - 1);
                y += 28;
            });

            // Entry QR Code (distinct from payment QR)
            doc.image(qrBuffer, 48, y + 16, { width: 140, height: 140 });
            doc.fillColor("#334155").fontSize(10).text("GATE ENTRY QR CODE", 205, y + 36);
            doc.fillColor("#64748b").fontSize(9).text("Present this QR code and Booking ID at the venue entrance for verification.", 205, y + 54, { width: 320 });
            doc.fillColor("#94a3b8").fontSize(8).text(`Ticket Signature: ${b.entryQrPayload}`, 205, y + 90, { width: 320 });

            doc.end();
        } catch (err) {
            console.error("PDF TICKET ERROR:", err);
            if (!res.headersSent) res.status(500).json({ success: false, message: "Unable to generate PDF ticket." });
        }
    });

    return router;
}

module.exports = createSeatBookingRouter;
