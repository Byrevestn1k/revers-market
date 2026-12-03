import { describe, expect, it } from 'vitest'
import { buildMapNodes, geoLevelForViewport } from './map-clusters'
import type { SellerProductPoint } from './map-sellers'

const point = (id: string, kind: SellerProductPoint['kind'], latitude = 50.45, longitude = 30.52): SellerProductPoint => ({
    id, kind, title: id, latitude, longitude, distanceBand: 'поруч', geoZone: 'Київ',
    category: { id: 'category', name: 'Категорія' }, owner: { id: 'owner-' + id, username: 'owner-' + id },
})
const options = { zoom: 12, width: 390, height: 480, filtered: true, mode: 'adaptive' as const }
const project = (item: SellerProductPoint) => ({ x: 120 + item.longitude, y: 160 + item.latitude })

describe('map clusters', () => {
    it('uses visible territory and zoom to switch administrative levels off near a city', () => {
        expect(geoLevelForViewport(6, { south: 44, north: 52 }, true)).toBe('region')
        expect(geoLevelForViewport(9, { south: 50, north: 51 }, true)).toBe('district')
        expect(geoLevelForViewport(12, { south: 50.5, north: 50.7 }, true)).toBeNull()
        expect(geoLevelForViewport(6, { south: 50.5, north: 50.6 }, true)).toBeNull()
        expect(geoLevelForViewport(6, { south: 44, north: 52 }, false)).toBeNull()
    })
    it('splits district groups into spatial markers at district zoom on narrow maps', () => {
        expect(geoLevelForViewport(7, { south: 50, north: 51, width: 390 }, true)).toBe('district')
        expect(geoLevelForViewport(8, { south: 50, north: 51, width: 390 }, true)).toBeNull()
        expect(geoLevelForViewport(9, { south: 50, north: 51, width: 320 }, true)).toBeNull()
        expect(geoLevelForViewport(8, { south: 50, north: 51, width: 800 }, true)).toBe('district')
    })
    it('renders one filtered product or request as an individual marker at count zoom', () => {
        expect(buildMapNodes([point('product', 'product')], project, options).map(({ type, items }) => [type, items.length])).toEqual([['product', 1]])
        expect(buildMapNodes([point('request', 'buyRequest')], project, options).map(({ type, items }) => [type, items.length])).toEqual([['request', 1]])
    })

    it('keeps nearby multiple results grouped at count zoom', () => {
        const nodes = buildMapNodes([point('one', 'product'), point('two', 'product', 50.4501, 30.5201)], project, options)
        expect(nodes).toHaveLength(1)
        expect(nodes[0]).toMatchObject({ type: 'cluster' })
        expect(nodes[0].items).toHaveLength(2)
    })

    it('retains same-coordinate results in one cluster', () => {
        const nodes = buildMapNodes([point('one', 'buyRequest'), point('two', 'buyRequest')], project, options)
        expect(nodes[0]).toMatchObject({ type: 'cluster' })
        expect(nodes[0].items).toHaveLength(2)
    })
    it('groups matching products at one point until that group is selected', () => {
        const products = [point('honey-1', 'product'), point('honey-2', 'product')]
        const productMode = { ...options, mode: 'products' as const, zoom: 17 }
        expect(buildMapNodes(products.slice(0, 1), project, productMode).map(node => node.type)).toEqual(['product'])
        const grouped = buildMapNodes(products, project, productMode)
        expect(grouped).toHaveLength(1)
        expect(grouped[0].type).toBe('cluster')
        expect(grouped[0].items.map(item => item.id)).toEqual(['honey-1', 'honey-2'])
        const revealed = buildMapNodes(products, project, { ...productMode, revealSelected: true, selectedIds: new Set(products.map(item => item.id)) })
        expect(revealed.map(node => node.type)).toEqual(['product', 'product'])
    })
    it('groups matching products at nearby screen positions without joining distant ones', () => {
        const products = [point('near-a', 'product', 50.45, 30.52), point('near-b', 'product', 50.451, 30.521), point('far', 'product', 50.55, 30.62)]
        const projected = (item: SellerProductPoint) => ({ x: (item.longitude - 30.52) * 1000 + 100, y: (item.latitude - 50.45) * 1000 + 100 })
        const nodes = buildMapNodes(products, projected, { ...options, mode: 'products', zoom: 17 })
        expect(nodes.find(node => node.items.some(item => item.id === 'near-a'))?.items.map(item => item.id).sort()).toEqual(['near-a', 'near-b'])
        expect(nodes.find(node => node.items.some(item => item.id === 'far'))?.type).toBe('product')
    })
    it('reveals each selected listing at two shared coordinates without changing their positions', () => {
        const points = [point('a', 'product'), point('b', 'product'), point('c', 'product', 50.46, 30.53), point('d', 'product', 50.46, 30.53)]
        const nodes = buildMapNodes(points, project, { ...options, revealSelected: true, selectedIds: new Set(points.map(item => item.id)) })
        expect(nodes).toHaveLength(4)
        expect(nodes.every(node => node.type === 'product' && node.items.length === 1)).toBe(true)
        expect(new Set(nodes.map(node => `${node.x}:${node.y}`)).size).toBe(4)
        expect(nodes.some(node => node.displaced)).toBe(true)
        expect(nodes.map(node => [node.items[0].id, node.latitude, node.longitude]).sort()).toEqual(points.map(item => [item.id, item.latitude, item.longitude]).sort())
    })
    it('keeps all sellers and selected listings at the same point in one group', () => {
        for (const count of [2, 5, 20, 110]) {
            const points = Array.from({ length: count }, (_, index) => point(String(index), 'product'))
            const selectedIds = new Set(points.slice(0, 8).map(item => item.id))
            for (const zoom of [12, 16, 18]) {
                const nodes = buildMapNodes(points, project, { ...options, zoom, selectedIds })
                expect(nodes).toHaveLength(1)
                expect(nodes[0].items).toHaveLength(count)
                expect(new Set(nodes[0].items.map(item => item.id)).size).toBe(count)
                expect(new Set(nodes[0].items.map(item => item.owner?.id)).size).toBe(count)
            }
        }
    })
    it.each([2, 5, 20, 110])('retains all %i nearby results with distinct public points', (count) => {
        const points = Array.from({ length: count }, (_, index) => point(String(index), 'product', 50.45 + index / 100000, 30.52 + index / 100000))
        const nodes = buildMapNodes(points, project, options)
        expect(nodes.flatMap(node => node.items)).toHaveLength(count)
        expect(new Set(nodes.flatMap(node => node.items.map(item => item.id))).size).toBe(count)
        expect(nodes.flatMap(node => node.items.map(item => item.latitude)).sort((a, b) => a - b)).toEqual(points.map(item => item.latitude))
    })
})
