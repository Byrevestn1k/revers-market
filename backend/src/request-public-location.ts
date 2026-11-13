// Shared projection for discovery and matching queries.
export const listingPublicLocationSql = (alias: 'p' | 'r', label: 'geo_zone' | 'geo_area', projection = 'public_point') => `
    CROSS JOIN LATERAL (SELECT
        CASE WHEN ${alias}.show_exact_location THEN ${alias}.latitude ELSE ST_Y(${alias}.approximate_location::geometry) END AS latitude,
        CASE WHEN ${alias}.show_exact_location THEN ${alias}.longitude ELSE ST_X(${alias}.approximate_location::geometry) END AS longitude,
        ${alias}.${label}, ${alias}.settlement_code, ${alias}.show_exact_location AS exact
    ) ${projection}`

export const requestPublicLocationSql = listingPublicLocationSql('r', 'geo_area')
