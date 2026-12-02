"""WGSL minifier: strips comments/whitespace and renames user identifiers to short names.

Safe-by-construction rules:
  * one global old->new map shared by ALL files, so every occurrence of a name changes consistently (no scope analysis
    needed) and shared include files stay byte-identical across programs;
  * never renamed: entry points, `override` constants, any name that is a WGSL keyword / builtin / type / enumerant,
    struct fields that look like swizzles, and any name a program uses without declaring it in its own include closure
    (e.g. constants prepended from JS);
  * tokens inside @builtin(...), @interpolate(...), @diagnostic(...) and directive lines are left untouched;
  * `// @keep a b c` in a source pins names explicitly.
"""
import re

RESERVED = set("""
alias break case const const_assert continue continuing default diagnostic discard else enable false fn for if let loop
override requires return struct switch true var while bool f16 f32 i32 u32 vec2 vec3 vec4 vec2f vec3f vec4f vec2i vec3i
vec4i vec2u vec3u vec4u vec2h vec3h vec4h mat2x2 mat2x3 mat2x4 mat3x2 mat3x3 mat3x4 mat4x2 mat4x3 mat4x4 mat2x2f mat2x3f
mat2x4f mat3x2f mat3x3f mat3x4f mat4x2f mat4x3f mat4x4f mat2x2h mat3x3h mat4x4h array atomic ptr sampler
sampler_comparison texture_1d texture_2d texture_2d_array texture_3d texture_cube texture_cube_array
texture_multisampled_2d texture_depth_multisampled_2d texture_external texture_storage_1d texture_storage_2d
texture_storage_2d_array texture_storage_3d texture_depth_2d texture_depth_2d_array texture_depth_cube
texture_depth_cube_array function private workgroup uniform storage handle read write read_write
rgba8unorm rgba8snorm rgba8uint rgba8sint rgba16uint rgba16sint rgba16float r32uint r32sint r32float rg32uint rg32sint
rg32float rgba32uint rgba32sint rgba32float bgra8unorm r8unorm r8snorm r8uint r8sint r16uint r16sint r16float rg8unorm
rg8snorm rg8uint rg8sint rg16uint rg16sint rg16float rgb10a2unorm rgb10a2uint rg11b10ufloat r16unorm rg16unorm rgba16unorm
vertex_index instance_index position front_facing frag_depth sample_index sample_mask local_invocation_id
local_invocation_index global_invocation_id workgroup_id num_workgroups clip_distances primitive_index
perspective linear flat center centroid sample first either
abs acos acosh all any arrayLength asin asinh atan atan2 atanh atomicAdd atomicAnd atomicCompareExchangeWeak
atomicExchange atomicLoad atomicMax atomicMin atomicOr atomicStore atomicSub atomicXor bitcast ceil clamp cos cosh
countLeadingZeros countOneBits countTrailingZeros cross degrees determinant distance dot dot4I8Packed dot4U8Packed dpdx
dpdxCoarse dpdxFine dpdy dpdyCoarse dpdyFine exp exp2 extractBits faceForward firstLeadingBit firstTrailingBit floor
fma fract frexp fwidth fwidthCoarse fwidthFine insertBits inverseSqrt ldexp length log log2 max min mix modf normalize
pack2x16float pack2x16snorm pack2x16unorm pack4x8snorm pack4x8unorm pack4xI8 pack4xU8 pack4xI8Clamp pack4xU8Clamp pow
quantizeToF16 radians reflect refract reverseBits round saturate select sign sin sinh smoothstep sqrt step
storageBarrier tan tanh textureBarrier textureDimensions textureGather textureGatherCompare textureLoad
textureNumLayers textureNumLevels textureNumSamples textureSample textureSampleBaseClampToEdge textureSampleBias
textureSampleCompare textureSampleCompareLevel textureSampleGrad textureSampleLevel textureStore transpose trunc
unpack2x16float unpack2x16snorm unpack2x16unorm unpack4x8snorm unpack4x8unorm unpack4xI8 unpack4xU8 workgroupBarrier
derivative_uniformity off info warning error whole old_value exchanged
vertex fragment compute group binding location builtin interpolate invariant align size id workgroup_size must_use blend_src
NULL Self abstract active alignas alignof as asm asm_fragment async attribute auto await become cast catch class co_await
co_return co_yield coherent column_major common compile compile_fragment concept const_cast consteval constexpr
constinit crate debugger decltype delete demote demote_to_helper do dynamic_cast enum explicit export extends extern
external fallthrough filter final finally friend from fxgroup get goto groupshared highp impl implements import inline
instanceof interface layout lowp macro macro_rules match mediump meta mod module move mut mutable namespace new nil
noexcept noinline nointerpolation non_coherent noncopyable noperspective null nullptr of operator package packoffset
partition pass patch pixelfragment precise precision premerge priv protected pub public readonly ref regardless register
reinterpret_cast require resource restrict self set shared sizeof smooth snorm static static_assert std subroutine super
target template this thread_local throw trait try type typedef typeid typename typeof union unless unorm unsafe unsized
use using varying virtual volatile wgsl where with writeonly yield
""".split())

TOKEN = re.compile(r"""
    (?P<ws>\s+)
  | (?P<cmt>//[^\n]*|/\*.*?\*/)
  | (?P<num>0[xX][0-9a-fA-F]+[iu]?|(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?[fhiu]?)
  | (?P<id>[A-Za-z_][A-Za-z0-9_]*)
  | (?P<p>.)
""", re.S | re.X)
SWIZZLE = re.compile(r"^(?:[xyzw]{1,4}|[rgba]{1,4})$")
GLUE = {"--", "++", "&&", "||", "<<", ">>", "<=", ">=", "==", "!=", "->", "//", "/*", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^="}
RAW_ATTRS = {"builtin", "interpolate", "diagnostic"}
ENTRY_ATTRS = {"vertex", "fragment", "compute"}
KEEP = re.compile(r"//\s*@keep\s+([^\n]*)")


def _names():
    a = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
    b = a + "0123456789_"
    for c in a:
        yield c
    for c in a:
        for d in b:
            yield c + d
    for c in a:
        for d in b:
            for e in b:
                yield c + d + e


class _File:
    """Tokenised WGSL source with declaration info."""

    def __init__(self, src):
        self.keep = set()
        for m in KEEP.finditer(src):
            self.keep.update(m.group(1).split())
        toks, sp = [], False
        for m in TOKEN.finditer(src):
            k = m.lastgroup
            if k in ("ws", "cmt"):
                sp = True
                continue
            toks.append([k, m.group(), sp])
            sp = False
        self.toks = toks
        n = len(toks)
        raw = self.raw = [False] * n        # True: never rename (attribute args, directives); None: struct field declaration
        member = self.member = [False] * n  # identifier right after "."
        self.idents, self.fields, self.entry = set(), set(), set()

        def skip_parens(i):                 # i at "(" -> index after the matching ")"
            d = 0
            while i < n:
                if toks[i][1] == "(":
                    d += 1
                elif toks[i][1] == ")":
                    d -= 1
                    if d == 0:
                        return i + 1
                i += 1
            return i

        def attr(j):                        # j at "@" -> index after the attribute (and its argument list)
            raw[j + 1] = True
            if j + 2 < n and toks[j + 2][1] == "(":
                e = skip_parens(j + 2)
                if toks[j + 1][1] in RAW_ATTRS:
                    for q in range(j + 2, e):
                        raw[q] = True
                return e
            return j + 2

        i, pending_entry = 0, False
        while i < n:
            k, t, _ = toks[i]
            if t == "@" and k == "p" and i + 1 < n:
                if toks[i + 1][1] in ENTRY_ATTRS:
                    pending_entry = True
                if toks[i + 1][1] in RAW_ATTRS:
                    i = attr(i)
                else:
                    raw[i + 1] = True       # attribute name stays; its arguments may reference user constants
                    i += 2
                continue
            if k == "id" and t in ("enable", "requires", "diagnostic") and (i == 0 or toks[i - 1][1] in (";", "}")):
                while i < n and toks[i][1] != ";":
                    raw[i] = True
                    i += 1
                continue
            if k == "id" and i > 0 and toks[i - 1][1] == "." and toks[i - 1][0] == "p":
                member[i] = True
            if k == "id" and t == "fn" and i + 1 < n and not member[i]:
                (self.entry if pending_entry else self.idents).add(toks[i + 1][1])
                pending_entry = False
                j, d = i + 2, 0
                while j < n:                # parameters: `name :` at paren depth 1
                    tt = toks[j][1]
                    if tt == "@" and toks[j][0] == "p":
                        j = attr(j)
                        continue
                    if tt == "(":
                        d += 1
                    elif tt == ")":
                        d -= 1
                        if d == 0:
                            break
                    elif d == 1 and toks[j][0] == "id" and j + 1 < n and toks[j + 1][1] == ":" and toks[j - 1][1] in ("(", ",", ")"):
                        self.idents.add(tt)
                    j += 1
            elif k == "id" and t in ("let", "var", "const", "alias") and i + 1 < n and not member[i]:
                j = i + 1
                if toks[j][1] == "<":       # var<uniform> / var<storage, read>
                    while j < n and toks[j][1] != ">":
                        j += 1
                    j += 1
                if j < n and toks[j][0] == "id":
                    self.idents.add(toks[j][1])
            elif k == "id" and t == "struct" and i + 2 < n and not member[i]:
                self.idents.add(toks[i + 1][1])
                j, d = i + 2, 0
                while j < n:
                    tt = toks[j][1]
                    if tt == "@" and toks[j][0] == "p":
                        j = attr(j)
                        continue
                    if tt == "{":
                        d += 1
                    elif tt == "}":
                        d -= 1
                        if d == 0:
                            break
                    elif d == 1 and toks[j][0] == "id" and j + 1 < n and toks[j + 1][1] == ":":
                        self.fields.add(tt)
                        raw[j] = None
                    j += 1
            i += 1
        self.used = {t for idx, (k, t, _) in enumerate(toks) if k == "id" and raw[idx] is False and not member[idx]}
        self.used_members = {t for idx, (k, t, _) in enumerate(toks) if k == "id" and member[idx]}
        self.all_ids = {t for k, t, _ in toks if k == "id"}

    def emit(self, mapping, fmap):
        out = []
        for idx, (k, t, sp) in enumerate(self.toks):
            if k == "id" and self.raw[idx] is not True:
                t = fmap.get(t, t) if (self.raw[idx] is None or self.member[idx]) else mapping.get(t, t)
            if out:
                a, b = out[-1][-1], t[0]
                wordy = (a.isalnum() or a == "_") and (b.isalnum() or b == "_")
                if wordy or (sp and (a + b) in GLUE):
                    out.append(" ")
            out.append(t)
        return "".join(out)


def minify_set(files, closures=None, rename=True):
    """files: {name: wgsl source (include lines already stripped)}; closures: {program: [file names it is built from]}.
    Returns {name: minified source}. One rename map is shared by all files, so shared includes stay shareable."""
    F = {k: _File(v) for k, v in files.items()}
    mapping, fmap = {}, {}
    if rename:
        closures = closures or {k: [k] for k in files}
        keep, used_all, entry = set(), set(RESERVED), set()
        for f in F.values():
            keep |= f.keep
            used_all |= f.all_ids
            entry |= f.entry
        # names a program uses without declaring them anywhere in its closure are external (e.g. prepended by JS): pin them
        for names in closures.values():
            decl = set().union(*(F[x].idents | F[x].entry for x in names))
            fdecl = set().union(*(F[x].fields for x in names))
            for x in names:
                keep |= F[x].used - decl
                keep |= F[x].used_members - fdecl
        idents = set().union(*(f.idents for f in F.values()))
        fields = set().union(*(f.fields for f in F.values()))
        freq = {}
        for f in F.values():
            for k, t, _ in f.toks:
                if k == "id":
                    freq[t] = freq.get(t, 0) + 1
        ren_ids = {x for x in idents if x not in RESERVED and x not in keep and x not in entry}
        ren_fields = {x for x in fields if x not in RESERVED and x not in keep and not SWIZZLE.match(x)}
        gen = (x for x in _names() if x not in used_all and x not in keep)
        for name in sorted(ren_ids | ren_fields, key=lambda x: (-freq.get(x, 0) * len(x), x)):
            new = next(gen)
            if name in ren_ids:
                mapping[name] = new
            if name in ren_fields:
                fmap[name] = new
    return {k: f.emit(mapping, fmap) for k, f in F.items()}


def minify(src, rename=True):
    return minify_set({"_": src}, rename=rename)["_"]


if __name__ == "__main__":
    import sys
    print(minify(open(sys.argv[1], encoding="utf-8").read()))
