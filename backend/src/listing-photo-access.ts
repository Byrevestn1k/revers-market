import { pool } from './db/client.js';

const listingPhoto = /^\/uploads\/(products|buy-requests)\/([0-9a-f-]{36}(?:\/[0-9a-f-]{36})?)\/(\d+)\.(jpg|png|webp|gif)$/i;

// Only paths produced by listing photo storage are accepted. The URL is also
// checked against the database; guessing a valid filesystem name is not enough.
export async function canReadListingPhoto(url: string, userId?: string): Promise<boolean> {
  const match = listingPhoto.exec(url);
  if (!match) return false;
  const kind = match[1].toLowerCase();
  const table = kind === 'products' ? 'product_photos' : 'buy_request_photos';
  const listings = kind === 'products' ? 'products' : 'buy_requests';
  const foreign = kind === 'products' ? 'product_id' : 'buy_request_id';
  const owner = kind === 'products' ? 'owner_id' : 'buyer_id';
  const publicStatus = kind === 'products' ? "l.status='active'" : "l.status<>'cancelled'";
  const key = `${match[2]}/${match[3]}.${match[4]}`;
  const result = await pool.query(`SELECT
    (SELECT count(*) > 0 AND bool_and((NOT l.moderation_hidden AND ${publicStatus}) OR COALESCE(l.${owner}=$2::uuid,false))
       FROM ${table} p JOIN ${listings} l ON l.id=p.${foreign} WHERE lower(p.url)=lower($1) OR lower(p.storage_key)=lower($3)) AS listing_access,
    EXISTS(SELECT 1 FROM orders o WHERE ($2::uuid=o.buyer_id OR $2::uuid=o.seller_id) AND
      (o.conditions_snapshot @> jsonb_build_object('photos',jsonb_build_array(jsonb_build_object('url',$1::text)))
       OR o.conditions_snapshot->'terms'->>'additionalPhotoUrl'=$1
       OR EXISTS(SELECT 1 FROM order_items i WHERE i.order_id=o.id AND
          (i.offer_terms_snapshot @> jsonb_build_object('photos',jsonb_build_array(jsonb_build_object('url',$1::text)))
           OR i.offer_terms_snapshot->>'additionalPhotoUrl'=$1)))) AS deal_access`, [url, userId ?? null, key]);
  return result.rows[0].listing_access === true || result.rows[0].deal_access === true;
}
