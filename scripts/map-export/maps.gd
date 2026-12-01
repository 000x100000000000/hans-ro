extends SceneTree

func _initialize():
	var args = OS.get_cmdline_user_args()
	if args.size() < 3 or not ProjectSettings.load_resource_pack(args[0], false):
		quit(1)
		return
	for name in args.slice(2):
		var scene = load("res://assets/ro/maps/" + name + ".glb")
		if not scene is PackedScene:
			push_error("Missing map " + name)
			quit(2)
			return
		var root_node = scene.instantiate()
		var doc = GLTFDocument.new()
		var state = GLTFState.new()
		var err = doc.append_from_scene(root_node, state)
		if err == OK:
			err = doc.write_to_filesystem(state, args[1].path_join(name + ".glb"))
		root_node.free()
		print(name, " export result ", err)
		if err != OK:
			quit(3)
			return
	quit()
