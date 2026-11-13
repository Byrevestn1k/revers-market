import { pool } from './db/client.js';

const listingPhoto = /^\/uploads\/(products|buy-requests)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?)\/(\d+)\.(jpg|png|webp|gif)$/i;

// Only paths produced by listing photo storage are accepted. The URL is also
// checked against the database; guessing a valid filesystem name is not enough.
export async function canReadListingPhoto(url: string, userId?: string): Promise<boolean> {
  const offer = /^\/uploads\/offers\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/([0-9a-z-]+))?\/(\d+)\.(jpg|png|webp|gif)$/.exec(url);
  if (offer) {
    if (!userId) return false;
    const result = await pool.query(`SELECT
      EXISTS(SELECT 1 FROM offers f JOIN buy_requests r ON r.id=f.buy_request_id
        WHERE f.id=$3::uuid AND (f.seller_id=$2::uuid OR r.buyer_id=$2::uuid) AND
        (EXISTS(SELECT 1 FROM offer_photos p WHERE p.offer_id=f.id AND p.url=$1)
         OR f.additional_photo_url=$1 OR f.terms->>'additionalPhotoUrl'=$1)) AS offer_access,
      EXISTS(SELECT 1 FROM orders o WHERE (o.buyer_id=$2::uuid OR o.seller_id=$2::uuid) AND
        (o.conditions_snapshot @> jsonb_build_object('photos',jsonb_build_array(jsonb_build_object('url',$1::text)))
         OR o.conditions_snapshot->'terms'->>'additionalPhotoUrl'=$1
         OR EXISTS(SELECT 1 FROM order_items i WHERE i.order_id=o.id AND
           (i.offer_terms_snapshot @> jsonb_build_object('photos',jsonb_build_array(jsonb_build_object('url',$1::text)))
            OR i.offer_terms_snapshot->>'additionalPhotoUrl'=$1)))) AS deal_access`, [url, userId, offer[1]]);
    return result.rows[0].offer_access === true || result.rows[0].deal_access === true;
  }
  const match = listingPhoto.exec(url);
  if (!match) return false;
  const kind = match[1].toLowerCase();
  const table = kind === 'products' ? 'product_photos' : 'buy_request_photos';
  const listings = kind === 'products' ? 'products' : 'buy_requests';
  const foreign = kind === 'products' ? 'product_id' : 'buy_request_id';
  const owner = kind === 'products' ? 'owner_id' : 'buyer_id';
  const publicStatus = kind === 'products' ? "l.status='active'" : "l.status<>'cancelled'";
  const key = `${match[2]}/${match[3]}.${match[4]}`;
  const listingId = match[2].split('/')[0];
  const dealLink = kind === 'products'
    ? "(EXISTS(SELECT 1 FROM order_items link WHERE link.order_id=o.id AND link.product_id=$4::uuid) OR EXISTS(SELECT 1 FROM direct_product_proposals link WHERE link.order_id=o.id AND link.product_id=$4::uuid))"
    : 'o.buy_request_id=$4::uuid';
  const result = await pool.query(`SELECT
    (SELECT count(*) > 0 AND bool_and((NOT l.moderation_hidden AND ${publicStatus}) OR COALESCE(l.${owner}=$2::uuid,false))
       FROM ${table} p JOIN ${listings} l ON l.id=p.${foreign} WHERE lower(p.url)=lower($1) OR lower(p.storage_key)=lower($3)) AS listing_access,
    EXISTS(SELECT 1 FROM orders o WHERE ($2::uuid=o.buyer_id OR $2::uuid=o.seller_id) AND ${dealLink} AND
      (o.conditions_snapshot @> jsonb_build_object('photos',jsonb_build_array(jsonb_build_object('url',$1::text)))
       OR o.conditions_snapshot->'terms'->>'additionalPhotoUrl'=$1
       OR EXISTS(SELECT 1 FROM order_items i WHERE i.order_id=o.id AND
          (i.offer_terms_snapshot @> jsonb_build_object('photos',jsonb_build_array(jsonb_build_object('url',$1::text)))
           OR i.offer_terms_snapshot->>'additionalPhotoUrl'=$1)))) AS deal_access`, [url, userId ?? null, key, listingId]);
  return result.rows[0].listing_access === true || result.rows[0].deal_access === true;
}
