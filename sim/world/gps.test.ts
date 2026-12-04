import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildGraph, findRoute, routeLength, spotNear } from './gps.ts';
import { MALIBU } from './malibu.ts';
import { onAnyRoad } from './roads.ts';
import { buildWorld } from './world.ts';

const world = buildWorld(MALIBU);
const graph = buildGraph(world);

test('the road graph joins the grid, the loop, the canyon, the harbor road and the pier', () => {
  assert.ok(graph.nodes.length > 30, `${graph.nodes.length} nodes`);
  for (const node of graph.nodes) assert.ok((graph.edges[graph.nodes.indexOf(node)] ?? []).length > 0);
});

test('a route between garages follows roads and is about as long as its line', () => {
  for (const from of world.garages) {
    for (const to of world.garages) {
      if (from === to) continue;
      const start = spotNear(world, from.exitX, from.exitZ), goal = spotNear(world, to.exitX, to.exitZ);
      assert.ok(start && goal);
      const route = findRoute(graph, start, goal);
      assert.ok(route, `${from.id} to ${to.id}`);
      assert.ok(route.points.length > 2);
      for (const [x, z] of route.points) assert.ok(onAnyRoad(world.index, x, z), `${from.id} to ${to.id} leaves the road at ${x},${z}`);
      assert.ok(Math.abs(routeLength(route.points) - route.metres) < route.metres * 0.05 + 15, `${from.id}-${to.id}: ${routeLength(route.points)} vs ${route.metres}`);
      const straight = Math.hypot(to.exitX - from.exitX, to.exitZ - from.exitZ);
      assert.ok(route.metres >= straight - 20 && route.metres < straight * 3 + 400, `${from.id}-${to.id}: ${route.metres} for ${straight}`);
    }
  }
});

test('a route along one street goes straight there', () => {
  const start = spotNear(world, 0, 400), goal = spotNear(world, 0, 150);
  assert.ok(start && goal);
  const route = findRoute(graph, start, goal);
  assert.ok(route);
  assert.ok(Math.abs(route.metres - 250) < 3, `${route.metres}`);
});

test('a route starts where the driver is and ends at the goal', () => {
  const start = spotNear(world, -380, -80), goal = spotNear(world, 700, 760);
  assert.ok(start && goal);
  const route = findRoute(graph, start, goal);
  assert.ok(route);
  const first = route.points[0], last = route.points[route.points.length - 1];
  assert.ok(first && last);
  assert.ok(Math.hypot(first[0] + 380, first[1] + 80) < 15);
  assert.ok(Math.hypot(last[0] - 700, last[1] - 760) < 15);
});
