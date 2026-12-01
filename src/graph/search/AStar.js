import { PriorityQueue } from '../extra/PriorityQueue.js';
import { HeuristicPolicyEuclid } from '../extra/HeuristicPolicy.js';

// compiled representation of a graph used by the search (per graph instance)

const graphCache = new WeakMap();

// initial capacity of the priority queue used by the dense search

const INITIAL_QUEUE_CAPACITY = 256;

/**
* A binary heap for the AStar search. Instead of objects it stores the F values
* and node indices in typed arrays which avoids allocations during the search.
*
* The compare logic behaves exactly like {@link PriorityQueue} with a compare
* function that orders items by their F value.
*
* @private
*/
class SearchQueue {

	/**
	* Constructs a new search queue.
	*
	* @param {Number} capacity - The initial capacity.
	*/
	constructor( capacity = INITIAL_QUEUE_CAPACITY ) {

		this.costs = new Float64Array( capacity );
		this.indices = new Int32Array( capacity );
		this.length = 0;

	}

	/**
	* Ensures the queue has the given capacity.
	*
	* @param {Number} capacity - The required capacity.
	*/
	ensureCapacity( capacity ) {

		if ( this.costs.length >= capacity ) return;

		let newCapacity = this.costs.length;

		while ( newCapacity < capacity ) newCapacity *= 2;

		const costs = new Float64Array( newCapacity );
		costs.set( this.costs );
		this.costs = costs;

		const indices = new Int32Array( newCapacity );
		indices.set( this.indices );
		this.indices = indices;

	}

	/**
	* Pushes an item to the queue.
	*
	* @param {Number} cost - The F value of the item.
	* @param {Number} index - The node index of the item.
	*/
	push( cost, index ) {

		this.ensureCapacity( this.length + 1 );

		const costs = this.costs;
		const indices = this.indices;

		let i = this.length;

		while ( i > 0 ) {

			const parent = ( i - 1 ) >> 1;

			if ( costs[ parent ] <= cost ) break;

			costs[ i ] = costs[ parent ];
			indices[ i ] = indices[ parent ];
			i = parent;

		}

		costs[ i ] = cost;
		indices[ i ] = index;
		this.length ++;

	}

	/**
	* Removes the item with the lowest F value from the queue and returns its node index.
	*
	* @return {Number} The node index.
	*/
	pop() {

		const costs = this.costs;
		const indices = this.indices;
		const length = this.length;

		const top = indices[ 0 ];

		const lastCost = costs[ length - 1 ];
		const lastIndex = indices[ length - 1 ];

		this.length = length - 1;
		const size = length - 1;

		if ( size > 0 ) {

			let i = 0;
			const half = size >> 1;

			while ( i < half ) {

				let child = ( i << 1 ) + 1;
				const right = child + 1;
				let bestCost = costs[ child ];

				if ( right < size && costs[ right ] < bestCost ) {

					child = right;
					bestCost = costs[ right ];

				}

				if ( bestCost >= lastCost ) break;

				costs[ i ] = bestCost;
				indices[ i ] = indices[ child ];
				i = child;

			}

			costs[ i ] = lastCost;
			indices[ i ] = lastIndex;

		}

		return top;

	}

	/**
	* Resets the queue.
	*/
	clear() {

		this.length = 0;

	}

}

/**
* Holds the per search object data that can be reused between search runs. All
* arrays are addressed by node index and use a generation stamp so a reset is
* done in constant time.
*
* @private
*/
class Workspace {

	/**
	* Constructs a new workspace.
	*
	* @param {Number} size - The amount of node indices.
	*/
	constructor( size ) {

		this.size = 0;
		this.generation = 0;
		this.queue = new SearchQueue();

		this.resize( size );

	}

	/**
	* Resizes the workspace so it can hold the given amount of node indices.
	*
	* @param {Number} size - The amount of node indices.
	*/
	resize( size ) {

		if ( size <= this.size ) return;

		this.size = size;
		this.costs = new Float64Array( size );
		this.frontierEdges = new Int32Array( size );
		this.frontierStamps = new Int32Array( size );
		this.treeStamps = new Int32Array( size );
		this.treeEdges = new Array( size );
		this.heuristicCache = new Float64Array( size );
		this.heuristicStamps = new Int32Array( size );
		this.order = new Array();
		this.generation = 0;

	}

	/**
	* Starts a new generation and returns it.
	*
	* @return {Number} The new generation.
	*/
	begin() {

		this.generation ++;

		if ( this.generation >= 2147483000 ) {

			this.frontierStamps.fill( 0 );
			this.treeStamps.fill( 0 );
			this.heuristicStamps.fill( 0 );
			this.generation = 1;

		}

		this.order.length = 0;
		this.queue.clear();

		return this.generation;

	}

}

/**
* Returns a compiled representation of the given graph. The representation stores
* node positions and adjacency data in dense arrays so the search can process the
* graph without repeated map lookups. The compiled data is cached and rebuilt
* whenever the graph's topology changes.
*
* @private
* @param {Graph} graph - The graph.
* @return {Object} The compiled graph.
*/
function compileGraph( graph ) {

	const revision = graph._revision;
	const cacheable = revision !== undefined;

	let compiled = cacheable ? graphCache.get( graph ) : undefined;

	if ( compiled !== undefined && compiled.revision === revision ) return compiled;

	const nodesMap = graph._nodes;
	const edgesMap = graph._edges;

	let maxIndex = - 1;

	for ( const index of nodesMap.keys() ) {

		if ( index > maxIndex ) maxIndex = index;

	}

	const size = maxIndex + 1;

	const positions = new Array( size ).fill( null );
	const offsets = new Int32Array( size + 1 );

	let total = 0;

	for ( let i = 0; i < size; i ++ ) {

		const node = nodesMap.get( i );

		if ( node !== undefined ) positions[ i ] = node.position;

		offsets[ i ] = total;

		const edges = edgesMap.get( i );
		if ( edges !== undefined ) total += edges.length;

	}

	offsets[ size ] = total;

	const tos = new Int32Array( total );
	const costs = new Float64Array( total );
	const edgeReferences = new Array( total );

	for ( let i = 0; i < size; i ++ ) {

		const edges = edgesMap.get( i );
		if ( edges === undefined ) continue;

		let k = offsets[ i ];

		for ( let j = 0, l = edges.length; j < l; j ++ ) {

			const edge = edges[ j ];

			tos[ k ] = edge.to;
			costs[ k ] = edge.cost;
			edgeReferences[ k ] = edge;

			k ++;

		}

	}

	compiled = {
		revision: revision,
		size: size,
		positions: positions,
		offsets: offsets,
		tos: tos,
		costs: costs,
		edgeReferences: edgeReferences
	};

	if ( cacheable === true ) graphCache.set( graph, compiled );

	return compiled;

}

/**
* Implementation of the AStar algorithm.
*
* @author Mugen87
*/
class AStar {

	/**
	* Constructs an AStar algorithm object.
	*
	* @param {Graph} graph - The graph.
	* @param {Number} source - The node index of the source node.
	* @param {Number} target - The node index of the target node.
	*/
	constructor( graph = null, source = - 1, target = - 1 ) {

		/**
		* The graph.
		* @type {?Graph}
		* @default null
		*/
		this.graph = graph;

		/**
		* The node index of the source node.
		* @type {Number}
		* @default - 1
		*/
		this.source = source;

		/**
		* The node index of the target node.
		* @type {Number}
		* @default - 1
		*/
		this.target = target;

		/**
		* Whether the search was successful or not.
		* @type {Boolean}
		* @default false
		*/
		this.found = false;

		/**
		* The heuristic of the search.
		* @type {Object}
		* @default HeuristicPolicyEuclid
		*/
		this.heuristic = HeuristicPolicyEuclid;

		this._cost = new Map(); // contains the "real" accumulative cost to a node
		this._shortestPathTree = new Map();
		this._searchFrontier = new Map();

		this._workspace = null;
		this._treeEdges = null;

	}

	/**
	* Executes the graph search. If the search was successful, {@link AStar#found}
	* is set to true.
	*
	* @return {AStar} A reference to this AStar object.
	*/
	search() {

		const graph = this.graph;

		if ( graph === null ) {

			this.found = false;

			return this;

		}

		const compiled = compileGraph( graph );

		// Graph searches use node indices to address arrays. Sparse indices would require
		// huge arrays so fall back to the generic implementation in that case. The same
		// applies if source or target are not part of the graph.

		if ( compiled.size > graph.getNodeCount() * 8 + 1024 || compiled.positions[ this.source ] == null || compiled.positions[ this.target ] == null ) {

			return this._searchGeneric();

		}

		const workspace = this._getWorkspace( compiled.size );

		return this._searchDense( graph, compiled, workspace );

	}

	/**
	* Returns a reusable workspace for the given capacity.
	*
	* @private
	* @param {Number} size - The amount of node indices.
	* @return {Workspace} The workspace.
	*/
	_getWorkspace( size ) {

		let workspace = this._workspace;

		if ( workspace === null ) {

			workspace = new Workspace( size );
			this._workspace = workspace;

		} else {

			workspace.resize( size );

		}

		return workspace;

	}

	/**
	* The dense implementation of the search.
	*
	* @private
	* @param {Graph} graph - The graph.
	* @param {Object} compiled - The compiled graph.
	* @param {Workspace} workspace - The workspace.
	* @return {AStar} A reference to this AStar object.
	*/
	_searchDense( graph, compiled, workspace ) {

		const generation = workspace.begin();

		const source = this.source;
		const target = this.target;

		const costs = workspace.costs;
		const frontierEdges = workspace.frontierEdges;
		const frontierStamps = workspace.frontierStamps;
		const treeStamps = workspace.treeStamps;
		const treeEdges = workspace.treeEdges;
		const order = workspace.order;

		const queue = workspace.queue;

		const shortestPathTree = this._shortestPathTree;
		const searchFrontier = this._searchFrontier;
		const cost = this._cost;

		const heuristic = this.heuristic;

		// The euclidean heuristic is used by default. Its calculation can be inlined
		// which makes a per-search cache of the heuristic values beneficial. All other
		// heuristics are evaluated the same way the generic implementation does it.

		const cacheHeuristic = heuristic === HeuristicPolicyEuclid;

		const positions = compiled.positions;
		const offsets = compiled.offsets;
		const edgeReferences = compiled.edgeReferences;

		const targetPosition = positions[ target ];
		const targetX = targetPosition.x;
		const targetY = targetPosition.y;
		const targetZ = targetPosition.z;

		const heuristicCache = workspace.heuristicCache;
		const heuristicStamps = workspace.heuristicStamps;

		// Begin with the source node. Note that the source has no frontier entry which
		// means it is not added to the shortest path tree.

		costs[ source ] = 0;

		queue.push( 0, source );

		while ( queue.length > 0 ) {

			const nextNodeIndex = queue.pop();

			if ( treeStamps[ nextNodeIndex ] === generation ) continue;

			const frontierEdgeIndex = frontierEdges[ nextNodeIndex ];

			if ( frontierStamps[ nextNodeIndex ] === generation && frontierEdgeIndex !== - 1 ) {

				// A node is part of the shortest path tree once its best edge is finalized.
				// Note that the tree is expanded in the order nodes are popped.

				treeStamps[ nextNodeIndex ] = generation;
				treeEdges[ nextNodeIndex ] = edgeReferences[ frontierEdgeIndex ];
				order.push( nextNodeIndex );

				shortestPathTree.set( nextNodeIndex, edgeReferences[ frontierEdgeIndex ] );

			}

			if ( nextNodeIndex === target ) {

				this.found = true;
				this._treeEdges = treeEdges;

				return this;

			}

			const baseCost = costs[ nextNodeIndex ];

			const start = offsets[ nextNodeIndex ];
			const end = offsets[ nextNodeIndex + 1 ];

			for ( let i = start; i < end; i ++ ) {

				const edge = edgeReferences[ i ];
				const to = edge.to;
				const G = baseCost + edge.cost;

				// H is the heuristic estimate of the distance to the target. Custom heuristics
				// are invoked for each edge (like in the generic implementation) so their
				// observable behaviour does not change.

				let H;

				if ( cacheHeuristic === false ) {

					H = heuristic.calculate( graph, to, target );

				}

				// We enhance our search frontier in two cases:
				// 1. If the node was never on the search frontier
				// 2. If the cost to this node is better than before

				if ( frontierStamps[ to ] !== generation || G < costs[ to ] ) {

					costs[ to ] = G;
					frontierEdges[ to ] = i;
					frontierStamps[ to ] = generation;

					cost.set( to, G );
					searchFrontier.set( to, edge );

					if ( cacheHeuristic === true ) {

						if ( heuristicStamps[ to ] === generation ) {

							H = heuristicCache[ to ];

						} else {

							const position = positions[ to ];
							const dx = position.x - targetX;
							const dy = position.y - targetY;
							const dz = position.z - targetZ;

							H = Math.sqrt( ( dx * dx ) + ( dy * dy ) + ( dz * dz ) );

							heuristicCache[ to ] = H;
							heuristicStamps[ to ] = generation;

						}

					}

					queue.push( G + H, to );

				}

			}

		}

		this.found = false;
		this._treeEdges = treeEdges;

		return this;

	}

	/**
	* Generic implementation of the search. It uses map lookups only and is therefore
	* able to handle graphs with sparse or non-numeric node indices.
	*
	* @private
	* @return {AStar} A reference to this AStar object.
	*/
	_searchGeneric() {

		const outgoingEdges = new Array();
		const pQueue = new PriorityQueue( compare );

		pQueue.push( {
			cost: 0,
			index: this.source
		} );

		// while the queue is not empty

		while ( pQueue.length > 0 ) {

			const nextNode = pQueue.pop();
			const nextNodeIndex = nextNode.index;

			// if the shortest path tree has the given node, we already found the shortest
			// path to this particular one

			if ( this._shortestPathTree.has( nextNodeIndex ) ) continue;

			// move this edge from the frontier to the shortest path tree

			if ( this._searchFrontier.has( nextNodeIndex ) === true ) {

				this._shortestPathTree.set( nextNodeIndex, this._searchFrontier.get( nextNodeIndex ) );

			}

			// if the target has been found exit

			if ( nextNodeIndex === this.target ) {

				this.found = true;
				this._treeEdges = null;

				return this;

			}

			// now relax the edges

			this.graph.getEdgesOfNode( nextNodeIndex, outgoingEdges );

			for ( let i = 0, l = outgoingEdges.length; i < l; i ++ ) {

				const edge = outgoingEdges[ i ];

				// A* cost formula : F = G + H

				// G is the cumulative cost to reach a node

				const G = ( this._cost.get( nextNodeIndex ) || 0 ) + edge.cost;

				// H is the heuristic estimate of the distance to the target

				const H = this.heuristic.calculate( this.graph, edge.to, this.target );

				// F is the sum of G and H

				const F = G + H;

				// We enhance our search frontier in two cases:
				// 1. If the node was never on the search frontier
				// 2. If the cost to this node is better than before

				if ( ( this._searchFrontier.has( edge.to ) === false ) || G < ( this._cost.get( edge.to ) ) ) {

					this._cost.set( edge.to, G );

					this._searchFrontier.set( edge.to, edge );

					pQueue.push( {
						cost: F,
						index: edge.to
					} );

				}

			}

		}

		this.found = false;
		this._treeEdges = null;

		return this;

	}

	/**
	* Returns the shortest path from the source to the target node as an array of node indices.
	*
	* @return {Array<Number>} The shortest path.
	*/
	getPath() {

		// array of node indices that comprise the shortest path from the source to the target

		const path = new Array();

		// just return an empty path if no path to target found or if no target has been specified

		if ( this.found === false || this.target === - 1 ) return path;

		// fast path: the parent edges are stored in an array

		if ( this._treeEdges !== null ) {

			let currentNode = this.target;

			path.push( currentNode );

			while ( currentNode !== this.source ) {

				currentNode = this._treeEdges[ currentNode ].from;

				path.push( currentNode );

			}

			path.reverse();

			return path;

		}

		// start with the target of the path

		let currentNode = this.target;

		path.push( currentNode );

		// while the current node is not the source node keep processing

		while ( currentNode !== this.source ) {

			// determine the parent of the current node

			currentNode = this._shortestPathTree.get( currentNode ).from;

			// push the new current node at the beginning of the array

			path.unshift( currentNode );

		}

		return path;

	}

	/**
	* Returns the search tree of the algorithm as an array of edges.
	*
	* @return {Array<Edge>} The search tree.
	*/
	getSearchTree() {

		if ( this._treeEdges !== null && this._workspace !== null ) {

			const order = this._workspace.order;
			const treeEdges = this._treeEdges;

			const searchTree = new Array();

			for ( let i = 0, l = order.length; i < l; i ++ ) {

				searchTree.push( treeEdges[ order[ i ] ] );

			}

			return searchTree;

		}

		return [ ...this._shortestPathTree.values() ];

	}

	/**
	* Clears the internal state of the object. A new search is now possible.
	*
	* @return {AStar} A reference to this AStar object.
	*/
	clear() {

		this.found = false;

		this._cost.clear();
		this._shortestPathTree.clear();
		this._searchFrontier.clear();

		if ( this._workspace !== null ) {

			this._workspace.order.length = 0;
			this._workspace.queue.clear();

		}

		this._treeEdges = null;

		return this;

	}

}


function compare( a, b ) {

	return ( a.cost < b.cost ) ? - 1 : ( a.cost > b.cost ) ? 1 : 0;

}


export { AStar };
