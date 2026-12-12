-- 058_deactivate_seeded_announcements.sql
-- Deactivate seeded static feature/GST/KYC promo popups so front desk users are never interrupted

UPDATE announcements
SET is_active = false
WHERE category IN ('system_update', 'feature_release')
  AND title IN (
    '56th GST Council Accommodation Slabs Live',
    'Mobile KYC QR Bridge & Zero-Desktop ID Masking'
  );
