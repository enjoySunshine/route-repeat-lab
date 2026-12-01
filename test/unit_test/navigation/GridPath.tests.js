/**
 * @author yuka grid path example
 */

const expect = require( 'chai' ).expect;
const YUKA = require( '../../../build/yuka.js' );

const AStar = YUKA.AStar;
const Graph = YUKA.Graph;
const NavNode = YUKA.NavNode;
const NavEdge = YUKA.NavEdge;
const Vector3 = YUKA.Vector3;

// The same grid setup as in examples/navigation/gridPath/src/GridPath.js:
// node index = y * size + x, node 0 is the bottom left point, the directions
// are processed in the order left, right, up, down.

const DIRECTIONS = [
	[ - 1, 0 ],
	[ 1, 0 ],
	[ 0, 1 ],
	[ 0, - 1 ]
];

function createPointGrid( size ) {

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

function findNodePath( graph, source, target ) {

	const search = new AStar( graph, source, target );
	search.search();

	return search.getPath();

}

// expected sequences

const PATH_4x4 = [ 0, 1, 5, 6, 10, 14, 15 ];

const PATH_RIGHT = [
	0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19,
	20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39
];

const PATH_UP = [
	0, 40, 80, 120, 160, 200, 240, 280, 320, 360, 400, 440, 480, 520, 560, 600, 640, 680,
	720, 760, 800, 840, 880, 920, 960, 1000, 1040, 1080, 1120, 1160, 1200, 1240, 1280,
	1320, 1360, 1400, 1440, 1480, 1520, 1560
];

const PATH_LONG = [
	0, 1, 41, 42, 82, 122, 123, 163, 164, 165, 205, 206, 246, 247, 287, 327, 328, 368,
	369, 370, 410, 411, 451, 452, 492, 532, 533, 573, 574, 614, 615, 655, 656, 657, 697,
	698, 738, 739, 779, 819, 820, 821, 861, 862, 902, 903, 943, 983, 984, 985, 1025, 1026,
	1066, 1067, 1107, 1108, 1148, 1188, 1189, 1190, 1230, 1270, 1271, 1311, 1312, 1313,
	1353, 1354, 1394, 1395, 1435, 1436, 1476, 1477, 1517, 1557, 1558, 1598, 1599
];

describe( 'Grid path routing', function () {

	const grid4 = createPointGrid( 4 );
	const grid40 = createPointGrid( 40 );

	it( 'should create a 4x4 grid with 16 points and 48 directed edges', function () {

		expect( grid4.getNodeCount() ).to.equal( 16 );
		expect( grid4.getEdgeCount() ).to.equal( 48 );

	} );

	it( 'should create a 40x40 grid with 1600 points and 6240 directed edges', function () {

		expect( grid40.getNodeCount() ).to.equal( 1600 );
		expect( grid40.getEdgeCount() ).to.equal( 6240 );

	} );

	it( 'should route from 0 to 15 on the 4x4 grid', function () {

		expect( findNodePath( grid4, 0, 15 ) ).to.deep.equal( PATH_4x4 );

	} );

	it( 'should route from 0 to 39 along the bottom row', function () {

		expect( findNodePath( grid40, 0, 39 ) ).to.deep.equal( PATH_RIGHT );

	} );

	it( 'should route from 0 to 1560 along the left column', function () {

		expect( findNodePath( grid40, 0, 1560 ) ).to.deep.equal( PATH_UP );

	} );

	it( 'should route from 0 to 1599 across the grid', function () {

		expect( findNodePath( grid40, 0, 1599 ) ).to.deep.equal( PATH_LONG );

	} );

	it( 'should keep all three routes separate when searched repeatedly', function () {

		for ( let i = 0; i < 20; i ++ ) {

			expect( findNodePath( grid40, 0, 1599 ) ).to.deep.equal( PATH_LONG );
			expect( findNodePath( grid40, 0, 39 ) ).to.deep.equal( PATH_RIGHT );
			expect( findNodePath( grid40, 0, 1560 ) ).to.deep.equal( PATH_UP );

		}

	} );

	it( 'should return the same route on a freshly created search object', function () {

		const first = findNodePath( grid40, 0, 1599 );
		const second = findNodePath( grid40, 0, 1599 );

		expect( first ).to.deep.equal( second );

	} );

} );
