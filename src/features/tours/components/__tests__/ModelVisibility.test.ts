import {
  BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Points,
  PointsMaterial, Scene, Vector3,
} from 'three'
import { expect, it } from 'vitest'
import { visibleBounds } from '../ModelVisibility'

it('frames the transformed visible mesh without distant transparent or hidden geometry', () => {
  const points = new Points(new BoxGeometry(), new PointsMaterial({ transparent: true, opacity: 0 }))
  points.position.z = 1000
  const hidden = new Group().add(new Mesh(new BoxGeometry(500, 500, 500)))
  hidden.visible = false
  const parent = new Mesh(new BoxGeometry(100, 100, 100), new MeshBasicMaterial({ visible: false }))
  const solid = new Mesh(new BoxGeometry(2, 4, 6), new MeshBasicMaterial({ opacity: 0 }))
  parent.position.x = 3
  solid.position.y = 4
  parent.add(solid)
  const scene = new Scene().add(points, hidden, parent)
  scene.position.z = 5
  const box = visibleBounds(scene)
  expect(box.getCenter(new Vector3()).toArray()).toEqual([3, 4, 5])
  expect(box.getSize(new Vector3()).toArray()).toEqual([2, 4, 6])
  solid.material.alphaTest = 0.5
  expect(visibleBounds(scene).isEmpty()).toBe(true)
})

it('frames every instance in WebGL mode without changing local geometry bounds', () => {
  const mesh = new InstancedMesh(new BoxGeometry(2, 2, 2), new MeshBasicMaterial(), 2)
  mesh.setMatrixAt(1, new Matrix4().makeTranslation(6, 0, 0))
  mesh.position.y = 1
  const box = visibleBounds(mesh)
  expect(box.min.toArray()).toEqual([-1, 0, -1])
  expect(box.max.toArray()).toEqual([7, 2, 1])
  expect(mesh.boundingBox?.min.toArray()).toEqual([-1, -1, -1])
})
