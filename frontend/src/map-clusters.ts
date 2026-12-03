import type { SellerProductPoint } from './map-sellers'

export type MapViewport = { south: number; north: number; west: number; east: number; width: number; height: number }
export type MapStage = 'count' | 'categories' | 'photos'
export function geoLevelForViewport(zoom: number, viewport: (Pick<MapViewport, 'south' | 'north'> & Partial<Pick<MapViewport, 'width'>>) | null, nationwide: boolean): 'region' | 'district' | null {
    if (!nationwide || !viewport) return null
    if (viewport.width !== undefined && viewport.width < 500 && zoom >= 8) return null
    const span = viewport.north - viewport.south
    if (zoom <= 7 && span >= 2) return 'region'
    if (zoom <= 9 && span >= .15) return 'district'
    return null
}
export function mapStage(zoom: number, width: number, height: number): MapStage {
    if (zoom >= 17 && width >= 280 && height >= 240) return 'photos'
    if (zoom >= 14) return 'categories'
    return 'count'
}

type Pixel = { x: number; y: number }
export type MapNode = Pixel & {
    id: string
    type: 'cluster' | 'seller' | 'product' | 'request'
    preview: 'count' | 'avatar' | 'category' | 'photo'
    items: SellerProductPoint[]
    latitude: number
    longitude: number
    anchor: Pixel
    size: number
    displaced: boolean
}
type DetailOptions = {
    zoom: number; width: number; height: number
    filtered: boolean
    mode?: 'adaptive' | 'sellers' | 'products'
    // A selected seller/group opens one page of individual listings on the map.
    selectedIds?: ReadonlySet<string>
    reservedPoints?: Pixel[]
    expandedPoint?: string | null
    revealSelected?: boolean
}

export function avatarInitials(owner?: SellerProductPoint['owner']) {
    const name = owner?.nickname || owner?.username || '?'
    const suffix = name.match(/\d+$/)?.[0]
    return suffix ? name[0].toLocaleUpperCase('uk-UA') + suffix.slice(-3) : name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toLocaleUpperCase('uk-UA')).join('')
}

/** Semantic markers first; screen layout never changes a listing's coordinates. */
export function buildMapNodes(points: SellerProductPoint[], project: (point: SellerProductPoint) => Pixel, options: DetailOptions): MapNode[] {
    const stage = mapStage(options.zoom, options.width, options.height)
    const selected = options.selectedIds ?? new Set<string>()
    const candidates: MapNode[] = []
    const makeNode = (items: SellerProductPoint[], type: MapNode['type']): MapNode => {
        const first = items[0], anchor = project(first)
        const preview = type === 'cluster' ? 'count' : type === 'seller' ? 'avatar' : (first.kind === 'product' && first.photoUrl ? 'photo' : 'category')
        return { id: `${type}:${first.kind}:${first.id}`, type, preview, items, latitude: first.latitude, longitude: first.longitude, anchor, ...anchor, size: preview === 'category' ? 40 : 44, displaced: false }
    }
    if (options.revealSelected) {
        const revealed = points.filter(item => selected.has(item.id))
        for (const item of revealed) candidates.push(makeNode([item], item.kind === 'product' ? 'product' : 'request'))
        points = points.filter(item => !selected.has(item.id))
    }
    const addAtPoint = (items: SellerProductPoint[]) => {
        const first = items[0]
        const atExpandedPoint = options.zoom >= 17 && options.expandedPoint === `${first.latitude}:${first.longitude}` && items.every(item => item.latitude === first.latitude && item.longitude === first.longitude)
        const owners = new Map<string, SellerProductPoint[]>()
        if (atExpandedPoint) for (const item of items) {
            const key = `${item.kind}:${item.owner?.id ?? item.id}`
            owners.set(key, [...(owners.get(key) ?? []), item])
        }
        if (owners.size > 1) {
            for (const group of owners.values()) candidates.push(makeNode(group, group.length > 1 ? 'seller' : group[0].kind === 'product' ? 'product' : 'request'))
            return true
        }
        return false
    }
    // At a wide zoom, cluster every point together first. This includes dense
    // locations, which must also split from their neighbours as the map zooms.
    if (stage === 'count' && options.mode !== 'products') {
        const ordered = [...points].sort((a, b) => a.id.localeCompare(b.id))
        const expanded = ordered.filter(item => `${item.latitude}:${item.longitude}` === options.expandedPoint)
        const clustered = expanded.length && addAtPoint(expanded) ? ordered.filter(item => `${item.latitude}:${item.longitude}` !== options.expandedPoint) : ordered
        for (const group of clusterMapProducts(clustered, options.zoom, project, 'count')) {
            const item = group.products[0]
            if (!addAtPoint(group.products)) candidates.push(makeNode(group.products, group.products.length > 1 ? 'cluster' : item.kind === 'product' ? 'product' : 'request'))
        }
    }
    // Keep all listings at the same public point together, including the
    // currently selected page and listings belonging to different sellers.
    const samePoint = new Map<string, SellerProductPoint[]>()
    for (const point of stage === 'count' && options.mode !== 'products' ? [] : points) {
        const key = `${point.latitude}:${point.longitude}`
        const group = samePoint.get(key) ?? []
        group.push(point); samePoint.set(key, group)
    }
    const pointGroups = [...samePoint.values()]
    if (options.mode === 'products') {
        for (let index = 0; index < pointGroups.length; index++) {
            const anchor = project(pointGroups[index][0])
            for (let next = pointGroups.length - 1; next > index; next--) {
                const other = project(pointGroups[next][0])
                if (Math.hypot(anchor.x - other.x, anchor.y - other.y) < 28) pointGroups[index].push(...pointGroups.splice(next, 1)[0])
            }
        }
    }
    const unique: SellerProductPoint[] = []
    for (const group of pointGroups) {
        if (options.mode === 'products' && group.length > 1) { candidates.push(makeNode(group, 'cluster')); continue }
        if (options.zoom < 17 && options.mode !== 'products' && group.length > 1) { candidates.push(makeNode(group, 'cluster')); continue }
        if (addAtPoint(group)) continue
        const oneOwner = group.every(item => item.kind === group[0].kind && item.owner?.id && item.owner.id === group[0].owner?.id)
        if (group.length > 1 && (!oneOwner || (group.length > 12 && options.mode !== 'products'))) candidates.push(makeNode(group, oneOwner ? 'seller' : 'cluster'))
        else unique.push(...group)
    }
    for (const kind of ['product', 'buyRequest'] as const) {
        const items = unique.filter((point) => point.kind === kind).sort((a, b) => a.id.localeCompare(b.id))
        const locations = new Map<string, SellerProductPoint[]>()
        for (const item of items) {
            const key = `${item.owner?.id ?? item.id}:${item.latitude}:${item.longitude}`
            const group = locations.get(key) ?? []
            group.push(item); locations.set(key, group)
        }
        for (const group of locations.values()) {
            const focused = group.filter((item) => selected.has(item.id))
            const remaining = group.filter((item) => !selected.has(item.id))
            for (const item of focused) candidates.push(makeNode([item], kind === 'product' ? 'product' : 'request'))
            if (!remaining.length) continue
            const individual = remaining.length === 1 || options.mode === 'products' || (options.mode !== 'sellers' && options.filtered && group.length <= 12)
            if (individual) for (const item of remaining) candidates.push(makeNode([item], kind === 'product' ? 'product' : 'request'))
            else candidates.push(makeNode(remaining, 'seller'))
        }
    }
    const isExpanded = (node: MapNode) => Boolean(options.expandedPoint && node.items.every(item => `${item.latitude}:${item.longitude}` === options.expandedPoint))
    candidates.sort((a, b) => Number(isExpanded(b)) - Number(isExpanded(a)) || Number(selected.has(b.items[0].id)) - Number(selected.has(a.items[0].id)) || a.id.localeCompare(b.id))
    // Photos depend on local crowding, not on whether this is a desktop or phone.
    const placed: MapNode[] = []
    const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(Math.max(min, max), value))
    const locate = (node: MapNode): Pixel | undefined => {
        for (const radius of [0, 52, 80, 108]) {
            const steps = radius ? Math.ceil(2 * Math.PI * radius / 32) : 1
            for (let step = 0; step < steps; step++) {
                const angle = step * 2 * Math.PI / steps - Math.PI / 2
                const x = clamp(node.anchor.x + Math.cos(angle) * radius, node.size / 2 + 6, options.width - node.size / 2 - 6)
                const y = clamp(node.anchor.y + Math.sin(angle) * radius, node.size / 2 + 6, options.height - node.size / 2 - 6)
                if ((options.reservedPoints ?? []).every(point => Math.hypot(point.x - x, point.y - y) >= node.size / 2 + 25) && placed.every((other) => Math.hypot(other.x - x, other.y - y) >= (other.size + node.size) / 2 + 8)) return { x, y }
            }
        }
    }
    for (const node of candidates) {
        let position = locate(node)
        if (!position && node.preview === 'photo') { node.size = 40; position = locate(node) }
        if (position) {
            Object.assign(node, position)
            node.displaced = Math.hypot(node.x - node.anchor.x, node.y - node.anchor.y) > 8
            placed.push(node)
        } else {
            // Dense streets retain an explicit numbered stack. No arbitrary product/photo collage.
            const available = placed.filter((other) => !other.items.some((item) => selected.has(item.id)) && (isExpanded(node) || !isExpanded(other)))
            const sameKind = available.filter((other) => other.items.every((item) => item.kind === node.items[0].kind))
            const fallback = placed.filter(other => isExpanded(node) || !isExpanded(other))
            const nearby = (sameKind.length ? sameKind : available.length ? available : fallback)
                .slice().sort((a, b) => Math.hypot(a.x - node.anchor.x, a.y - node.anchor.y) - Math.hypot(b.x - node.anchor.x, b.y - node.anchor.y))[0]
            if (nearby) { nearby.type = 'cluster'; nearby.preview = 'count'; nearby.items.push(...node.items) }
            else { Object.assign(node, { x: clamp(node.x, 24, options.width - 24), y: clamp(node.y, 24, options.height - 24) }); placed.push(node) }
        }
    }
    return placed
}
export function inViewport(point: SellerProductPoint, viewport: MapViewport): boolean {
    return point.latitude >= viewport.south && point.latitude <= viewport.north &&
        (viewport.west <= viewport.east ? point.longitude >= viewport.west && point.longitude <= viewport.east : point.longitude >= viewport.west || point.longitude <= viewport.east)
}
export function clusterMapProducts(products: SellerProductPoint[], zoom: number, project: (point: SellerProductPoint) => { x: number; y: number }, stage: MapStage) {
    const groups: { latitude: number; longitude: number; products: SellerProductPoint[]; x: number; y: number }[] = []
    const spacing = stage === 'photos' ? 86 : stage === 'categories' ? 68 : 58
    for (const product of products) {
        const pixel = project(product)
        const group = groups.find((item) => Math.hypot(item.x - pixel.x, item.y - pixel.y) < spacing)
        if (group) group.products.push(product)
        else groups.push({ latitude: product.latitude, longitude: product.longitude, products: [product], ...pixel })
    }
    return groups
}
