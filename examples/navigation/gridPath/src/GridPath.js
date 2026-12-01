import { Graph, NavNode, NavEdge, Vector3, AStar } from '../../../../build/yuka.module.js';

// The four cardinal directions in the exact order that determines how the
// search expands equal cost frontiers. Coordinates are ( x, y ) on the grid,
// the world positions use x and z (y is always 0).
const DIRECTIONS = [
	[ - 1, 0 ],
	[ 1, 0 ],
	[ 0, 1 ],
	[ 0, - 1 ]
];

/**
* Creates a point grid. Node 0 is at the bottom left corner, the node indices
* grow to the right first and then upwards in rows (index = y * size + x).
*
* Horizontal and vertical neighbors are connected with cost 1 in both directions,
* diagonal connections do not exist.
*
* @param {Number} size - The amount of points per axis.
* @return {Graph} The navigation graph of the grid.
*/
export function createPointGrid( size ) {

	const graph = new Graph();
	graph.digraph = true;

	for ( let y = 0; y < size; y ++ ) {

		for ( let x = 0; x < size; x ++ ) {

			graph.addNode( new NavNode( y * size + x, new Vector3( x, 0, y ) ) );

		}

	}

	for ( let y = 0; y < size; y ++ ) {

		for ( let x = 0; x < size; x ++ ) {

			const index = y * size + x;

			for ( let i = 0; i < DIRECTIONS.length; i ++ ) {

				const [ dx, dy ] = DIRECTIONS[ i ];

				const nx = x + dx;
				const ny = y + dy;

				if ( nx < 0 || ny < 0 || nx >= size || ny >= size ) continue;

				const neighbor = ny * size + nx;

				if ( graph.hasEdge( index, neighbor ) === false ) {

					graph.addEdge( new NavEdge( index, neighbor, 1 ) );

				}

			}

		}

	}

	return graph;

}

/**
* Finds the shortest path between two grid nodes and returns the node indices.
*
* @param {Graph} graph - The grid graph.
* @param {Number} source - The index of the source node.
* @param {Number} target - The index of the target node.
* @return {Array<Number>} The node indices of the path.
*/
export function findNodePath( graph, source, target ) {

	const search = new AStar( graph, source, target );
	search.search();

	return search.getPath();

}

/**
* Measures a fixed amount of repeated searches. Every iteration creates a new
* AStar instance, performs the search and fetches the path. Multiple rounds are
* executed so the returned median is less affected by single outliers.
*
* @param {Graph} graph - The grid graph.
* @param {Number} source - The index of the source node.
* @param {Number} target - The index of the target node.
* @param {Number} iterations - The amount of searches per round.
* @param {Number} rounds - The amount of rounds.
* @return {Object} The totals of all rounds and the median total (in milliseconds).
*/
export function measureRepeatedSearches( graph, source, target, iterations = 20, rounds = 5 ) {

	const now = () => ( typeof performance !== 'undefined' ? performance.now() : Date.now() );

	const totals = new Array();

	for ( let r = 0; r < rounds; r ++ ) {

		const start = now();

		for ( let i = 0; i < iterations; i ++ ) {

			const search = new AStar( graph, source, target );
			search.search();
			search.getPath();

		}

		totals.push( now() - start );

	}

	totals.sort( ( a, b ) => a - b );

	return {
		totals: totals,
		median: totals[ Math.floor( rounds / 2 ) ]
	};

}
