// Shared projection for discovery and matching queries.
export const listingPublicLocationSql = (alias: 'p' | 'r', label: 'geo_zone' | 'geo_area', projection = 'public_point') => `
    CROSS JOIN LATERAL (SELECT
        ST_Y(${alias}.public_location::geometry) AS latitude,
        ST_X(${alias}.public_location::geometry) AS longitude,
        ${alias}.${label}, ${alias}.settlement_code, ${alias}.show_exact_location AS exact
    ) ${projection}`

export const requestPublicLocationSql = listingPublicLocationSql('r', 'geo_area')
