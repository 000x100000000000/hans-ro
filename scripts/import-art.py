"""Read selected sprite/terrain resources from a local Godot 4 PCK."""
import argparse
import hashlib
import io
import json
import re
import struct
import gzip
from pathlib import Path

from PIL import Image


class Pack:
    def __init__(self, filename):
        self.file = open(filename, "rb")
        magic, fmt, _, _, _, flags, self.base, index = struct.unpack("<4s5I2Q", self.file.read(40))
        if magic != b"GDPC" or fmt != 4 or flags & 1:
            raise ValueError("Expected an unencrypted Godot 4 format-4 pack")
        self.file.seek(index)
        self.entries = {}
        for _ in range(struct.unpack("<I", self.file.read(4))[0]):
            length, = struct.unpack("<I", self.file.read(4))
            name = self.file.read(length).rstrip(b"\0").decode("utf8")
            offset, size, digest, entry_flags = struct.unpack("<QQ16sI", self.file.read(36))
            self.entries[name] = (offset, size, digest, entry_flags)

    def read(self, name):
        offset, size, digest, flags = self.entries[name]
        if flags & 1:
            raise ValueError("Encrypted asset")
        self.file.seek(self.base + offset)
        data = self.file.read(size)
        if hashlib.md5(data).digest() != digest:
            raise ValueError("Asset checksum mismatch: " + name)
        return data

    def texture(self, name):
        if name in self.entries:
            return Image.open(io.BytesIO(self.read(name))).convert("RGBA")
        imported = self.read(name + ".import").decode()
        target = re.search(r'path(?:\.\w+)?="res://([^"]+)"', imported)[1]
        raw = self.read(target)
        for signature in (b"RIFF", b"\x89PNG", b"\xff\xd8\xff"):
            offset = raw.find(signature)
            if offset >= 0:
                return Image.open(io.BytesIO(raw[offset:])).convert("RGBA")
        if raw[:4] == b"GST2":
            _, _, width, height, _, format_id = struct.unpack_from("<IIHHII", raw, 36)
            modes = {0:"L", 1:"LA", 4:"RGB", 5:"RGBA"}
            if format_id in modes:
                return Image.frombytes(modes[format_id], (width,height),raw[56:]).convert("RGBA")
        raise ValueError("Unsupported texture: " + name)


def import_trial(pack, public):
    sprite_dir = public / "sprites"
    sprite_dir.mkdir(parents=True, exist_ok=True)
    field = json.loads((public / "data/field.json").read_text("utf8"))
    jobs = [j["id"] for j in field["jobs"]]
    bodies = [j + s for j in jobs for s in ("", "_f")]
    heads = [f"head_{sex}_{i}" for sex in ("m","f") for i in range(1, 7)]
    mobs = {x for wave in field["waves"] for x in wave["pool"]}
    mobs.update(b["id"] for b in field["bosses"])
    sprites = bodies + heads + sorted(mobs) + ["npc_weapon_master","npc_teleporter","npc_kafra","npc_portal","weapon_sword","weapon_sword_f","weapon_bow","weapon_bow_f"]
    for sprite in sprites:
        prefix = "assets/ro/sprites/" + sprite
        if prefix + ".json" not in pack.entries:
            continue
        (sprite_dir / (sprite+".json")).write_bytes(pack.read(prefix+".json"))
        pack.texture(prefix+".png").save(sprite_dir / (sprite+".png"))
    palettes = json.loads(pack.read("assets/ro/palettes.json"))
    for sprite in bodies + heads:
        key = sprite.replace("head_", "hair_") if sprite in heads else "body_"+sprite
        index_image = pack.texture("assets/ro/sprites/"+sprite+".idx.png")
        import numpy as np
        pixels = np.array(index_image)
        for color in (1,2,3):
            rgb = palettes.get(f"{key}_{color}")
            if rgb:
                palette = np.frombuffer(bytes.fromhex(rgb), dtype=np.uint8).reshape((-1,3))
                colored = pixels.copy()
                colored[:,:,:3] = palette[pixels[:,:,0]]
                Image.fromarray(colored).save(sprite_dir / f"{sprite}-c{color}.png")
    fx = public / "effects"
    fx.mkdir(exist_ok=True)
    for name in ("lightning","maemor","arrowshot","invenom","heal","bash","joblvup","icecrash","poison","ac_concentration"):
        prefix = "assets/ro/effects/"+name
        if prefix+".json" in pack.entries:
            (fx/(name+".json")).write_bytes(pack.read(prefix+".json"))
            pack.texture(prefix+".png").save(fx/(name+".png"))
    for name in ("bolt_fire","bolt_icearrow"):
        pack.texture("assets/ro/effects/tex/"+name+".png").save(fx/(name+".png"))
    pack.texture("assets/ro/ui/loading/loading00.png").convert("RGB").save(public/"loading.webp", quality=88)
    for name in ("prontera","prt_fild08"):
        data = gzip.decompress(pack.read("assets/ro/maps/"+name+".gat"))
        assert data[:4] == b"GAT1"
        w,h = struct.unpack_from("<II",data,4)
        size = w*h
        info = data[16+size*20:16+size*21]
        (public/"maps"/(name+".grid")).write_bytes(struct.pack("<II",w,h)+info+data[16:16+4*size])
    print("Imported local artwork for", len(bodies), "bodies and", len(mobs), "field monsters.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("pack")
    parser.add_argument("--list")
    parser.add_argument("--public",type=Path,default=Path("public"))
    args = parser.parse_args()
    pack = Pack(args.pack)
    if args.list is None:
        import_trial(pack,args.public)
    else:
        print("\n".join(k for k in pack.entries if re.search(args.list,k)))
