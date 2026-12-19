"""Draws the Case 1 hall camera picture as pixel art, in code.

Usage: python3 scripts/make-hall-camera.py public/evidence/cctv-hall-01.jpg

The scene follows the record's caption: Chef Mint walks out of the breakroom,
face to the camera, name stitched on the coat, a frosting spatula with green
flecks in the right hand, a folded sheet of paper in the coat pocket.
Drawn at 240x160 and scaled up six times with hard pixels.
"""
import sys
from PIL import Image, ImageDraw

W, H, SCALE = 240, 160, 6

COCOA = (53, 31, 50)
VANILLA = (255, 246, 222)
PINK = (255, 150, 203)
CHERRY = (255, 80, 111)
MINT = (121, 234, 196)
APPLE = (122, 226, 72)
LEAF_DARK = (63, 150, 60)
BRICK = (156, 82, 59)
BRICK_LINE = (125, 63, 46)
PANEL = (118, 58, 46)
FLOOR_A = (96, 110, 146)
FLOOR_B = (74, 86, 120)
ROOM = (29, 78, 95)
ROOM_LIGHT = (52, 116, 132)
STEEL = (207, 216, 227)
STEEL_DARK = (150, 162, 180)
COAT = (253, 253, 245)
COAT_SHADE = (216, 216, 204)
SKIN = (242, 194, 155)
SKIN_SHADE = (214, 160, 122)
TROUSER = (70, 70, 100)
PAPER = (255, 240, 170)

FONT = {
    "B": ["1110", "1001", "1001", "1110", "1001", "1001", "1110"],
    "R": ["1110", "1001", "1001", "1110", "1010", "1001", "1001"],
    "E": ["1111", "1000", "1000", "1110", "1000", "1000", "1111"],
    "A": ["0110", "1001", "1001", "1111", "1001", "1001", "1001"],
    "K": ["1001", "1010", "1100", "1100", "1010", "1001", "1001"],
    "O": ["0110", "1001", "1001", "1001", "1001", "1001", "0110"],
    "M": ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
}
SMALL = {
    "M": ["10001", "11011", "10101", "10001", "10001"],
    "I": ["111", "010", "010", "010", "111"],
    "N": ["1001", "1101", "1011", "1001", "1001"],
    "T": ["111", "010", "010", "010", "010"],
}


def text(draw, x, y, word, font, color):
    for ch in word:
        glyph = font[ch]
        for row, line in enumerate(glyph):
            for col, bit in enumerate(line):
                if bit == "1":
                    draw.point((x + col, y + row), fill=color)
        x += len(glyph[0]) + 1
    return x


def background():
    img = Image.new("RGB", (W, H), BRICK)
    d = ImageDraw.Draw(img)
    # Ceiling shadow and brick wall.
    d.rectangle([0, 0, W, 7], fill=(74, 45, 69))
    for y in range(8, 92):
        if (y - 8) % 8 == 7:
            d.line([0, y, W, y], fill=BRICK_LINE)
    for row, y in enumerate(range(8, 92, 8)):
        for x in range(8 if row % 2 else 0, W, 16):
            d.line([x, y, x, y + 6], fill=BRICK_LINE)
    # Candy stripe rail and the lower wall panel.
    for x in range(0, W):
        d.line([x, 92, x, 95], fill=CHERRY if (x // 4) % 2 else VANILLA)
    d.rectangle([0, 96, W, 111], fill=PANEL)
    d.line([0, 96, W, 96], fill=COCOA)
    d.line([0, 111, W, 111], fill=COCOA)
    # Floor tiles, wider toward the camera.
    y = 112
    for row, (height, size) in enumerate([(6, 12), (8, 16), (10, 20), (12, 24), (12, 28)]):
        for col in range(-12, 13):
            x0 = 120 + col * size
            d.rectangle([x0, y, x0 + size - 1, y + height - 1], fill=FLOOR_A if (col + row) % 2 else FLOOR_B)
        y += height
    # Breakroom doorway: striped frame, dark room, fridge and a shelf of jars.
    for y in range(34, 112):
        for x in range(26, 98):
            if x < 31 or x > 92 or y < 39:
                d.point((x, y), fill=PINK if ((x + y) // 4) % 2 else VANILLA)
    d.rectangle([26, 34, 97, 111], outline=COCOA)
    d.rectangle([31, 39, 92, 111], fill=ROOM, outline=COCOA)
    d.polygon([(44, 40), (80, 40), (88, 58), (36, 58)], fill=ROOM_LIGHT)
    d.rectangle([54, 40, 70, 42], fill=VANILLA)
    d.rectangle([36, 54, 60, 110], fill=STEEL, outline=COCOA)
    d.line([36, 74, 60, 74], fill=COCOA)
    d.rectangle([56, 60, 57, 70], fill=STEEL_DARK)
    d.rectangle([56, 80, 57, 96], fill=STEEL_DARK)
    d.rectangle([38, 56, 42, 72], fill=(232, 238, 245))
    d.line([66, 76, 90, 76], fill=COCOA)
    d.line([66, 94, 90, 94], fill=COCOA)
    for x, color in [(68, PINK), (75, MINT), (82, VANILLA)]:
        d.rectangle([x, 68, x + 4, 75], fill=color, outline=COCOA)
        d.rectangle([x, 86, x + 4, 93], fill=color, outline=COCOA)
    # The open door leaf, swung back against the wall.
    d.rectangle([12, 36, 25, 111], fill=(217, 112, 159), outline=COCOA)
    d.rectangle([15, 46, 22, 60], fill=ROOM_LIGHT, outline=COCOA)
    d.rectangle([21, 78, 23, 80], fill=VANILLA)
    # Sign over the door.
    d.rectangle([35, 20, 88, 32], fill=VANILLA, outline=COCOA)
    text(d, 39, 23, "BREAKROOM", FONT, COCOA)
    # Wall clock at 2:18.
    d.ellipse([190, 20, 212, 42], fill=VANILLA, outline=COCOA)
    d.ellipse([191, 21, 211, 41], outline=CHERRY)
    d.line([201, 31, 209, 34], fill=COCOA)
    d.line([201, 31, 206, 29], fill=COCOA)
    d.point((201, 31), fill=CHERRY)
    # The ficus by the wall.
    d.rectangle([203, 98, 221, 113], fill=(201, 112, 63), outline=COCOA)
    d.rectangle([201, 96, 223, 99], fill=(222, 134, 80), outline=COCOA)
    d.line([212, 70, 212, 96], fill=(110, 70, 50))
    for cx, cy, r, color in [(212, 62, 10, LEAF_DARK), (203, 72, 8, LEAF_DARK), (222, 74, 8, LEAF_DARK),
                             (209, 58, 6, APPLE), (219, 66, 5, APPLE), (203, 68, 4, APPLE), (214, 78, 5, APPLE)]:
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=color)
    # Green flecks on the floor, from the door toward the camera.
    for x, y in [(96, 116), (103, 119), (109, 124), (117, 127), (112, 133), (124, 131)]:
        d.rectangle([x, y, x + 1, y], fill=APPLE)
    # Shadow under the chef.
    d.ellipse([120, 136, 168, 146], fill=(52, 60, 88))
    return img


def chef():
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    # Legs and shoes, one step forward.
    d.rectangle([131, 114, 140, 139], fill=TROUSER)
    d.rectangle([144, 114, 153, 134], fill=TROUSER)
    for x, y in [(133, 118), (137, 124), (134, 130), (146, 118), (150, 124), (147, 130)]:
        d.point((x, y), fill=(110, 110, 140))
    d.rectangle([129, 139, 141, 143], fill=COCOA)
    d.rectangle([143, 134, 155, 138], fill=COCOA)
    # Coat.
    d.rectangle([122, 72, 162, 116], fill=COAT)
    d.rectangle([156, 74, 162, 116], fill=COAT_SHADE)
    d.line([138, 76, 138, 116], fill=COAT_SHADE)
    for y in (82, 90, 98, 106):
        d.rectangle([133, y, 134, y + 1], fill=(138, 138, 160))
    # Name stitched on the coat.
    text(d, 142, 80, "MINT", SMALL, (27, 99, 50))
    d.line([142, 86, 159, 86], fill=(27, 99, 50))
    # Pocket with the folded sheet of paper.
    d.line([146, 101, 158, 101], fill=(150, 150, 140))
    d.rectangle([149, 93, 155, 101], fill=PAPER, outline=(170, 150, 90))
    d.line([150, 97, 154, 97], fill=(170, 150, 90))
    # Neckerchief.
    d.polygon([(134, 70), (150, 70), (142, 78)], fill=MINT)
    # Left arm at the side (viewer's right).
    d.rectangle([162, 74, 169, 104], fill=COAT_SHADE)
    d.rectangle([163, 105, 168, 110], fill=SKIN)
    # Right arm, raised, with the frosting spatula (viewer's left).
    d.rectangle([115, 74, 122, 90], fill=COAT)
    d.rectangle([106, 84, 118, 91], fill=COAT)
    d.rectangle([101, 82, 107, 90], fill=SKIN)
    d.rectangle([102, 68, 105, 82], fill=(125, 63, 46))
    d.rectangle([101, 36, 106, 68], fill=STEEL)
    d.line([106, 38, 106, 68], fill=STEEL_DARK)
    d.rectangle([102, 34, 105, 36], fill=STEEL)
    for x, y in [(102, 40), (104, 44), (103, 49), (105, 53), (102, 57), (104, 61), (103, 65), (102, 46), (104, 56)]:
        d.point((x, y), fill=APPLE)
    for x, y in [(103, 51), (102, 42), (104, 59), (102, 63)]:
        d.rectangle([x, y, x + 1, y + 1], fill=APPLE)
    # Head, face to the camera.
    d.rectangle([132, 52, 152, 71], fill=SKIN)
    d.rectangle([150, 54, 152, 71], fill=SKIN_SHADE)
    d.rectangle([137, 59, 138, 61], fill=COCOA)
    d.rectangle([146, 59, 147, 61], fill=COCOA)
    d.line([136, 56, 139, 56], fill=(90, 58, 46))
    d.line([145, 56, 148, 56], fill=(90, 58, 46))
    d.rectangle([134, 63, 135, 64], fill=PINK)
    d.rectangle([149, 63, 150, 64], fill=PINK)
    d.rectangle([137, 65, 147, 66], fill=(90, 58, 46))
    d.point((136, 64), fill=(90, 58, 46))
    d.point((148, 64), fill=(90, 58, 46))
    d.rectangle([141, 62, 143, 64], fill=SKIN_SHADE)
    # Chef hat with a mint leaf.
    d.ellipse([127, 28, 141, 44], fill=COAT)
    d.ellipse([135, 25, 149, 43], fill=COAT)
    d.ellipse([143, 28, 157, 44], fill=COAT)
    d.rectangle([130, 40, 154, 52], fill=COAT)
    d.line([130, 46, 154, 46], fill=COAT_SHADE)
    d.rectangle([152, 40, 154, 52], fill=COAT_SHADE)
    d.rectangle([141, 48, 143, 50], fill=LEAF_DARK)
    d.point((142, 47), fill=APPLE)
    # One pixel cocoa outline around the whole figure.
    alpha = layer.split()[3]
    solid = alpha.load()
    outline = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    out = outline.load()
    for y in range(H):
        for x in range(W):
            if solid[x, y]:
                continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < W and 0 <= ny < H and solid[nx, ny]:
                    out[x, y] = COCOA + (255,)
                    break
    outline.alpha_composite(layer)
    return outline


def main():
    target = sys.argv[1]
    img = background().convert("RGBA")
    img.alpha_composite(chef())
    big = img.convert("RGB").resize((W * SCALE, H * SCALE), Image.NEAREST)
    big.save(target, quality=90)
    print("wrote", target, big.size)


if __name__ == "__main__":
    main()
