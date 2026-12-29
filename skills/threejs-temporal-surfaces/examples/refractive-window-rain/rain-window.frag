#ifdef GL_ES
precision highp float;
#endif

varying vec2 vUv;
uniform sampler2D u_tex0;
uniform vec2 u_tex0_resolution;
uniform float u_time;
uniform vec2 u_resolution;
uniform float u_speed;
uniform float u_intensity;
uniform float u_normal;
uniform float u_brightness;
uniform float u_blur_intensity;
uniform float u_zoom;
uniform int u_blur_iterations;
uniform bool u_panning;
uniform bool u_post_processing;
uniform bool u_lightning;
uniform bool u_texture_fill;

#define S(a, b, t) smoothstep(a, b, t)

vec3 N13(float p) {
    vec3 p3 = fract(vec3(p) * vec3(.1031, .11369, .13787));
    p3 += dot(p3, p3.yzx + 19.19);
    return fract(vec3((p3.x + p3.y) * p3.z, (p3.x + p3.z) * p3.y, (p3.y + p3.z) * p3.x));
}

float N(float t) {
    return fract(sin(t * 12345.564) * 7658.76);
}

float Saw(float b, float t) {
    return S(0., b, t) * (1. - S(b, 1., t));
}

vec2 DropLayer2(vec2 uv, float t) {
    vec2 UV = uv;

    uv.y += t * 0.75;
    vec2 a = vec2(6., 1.);
    vec2 grid = a * 2.;
    vec2 id = floor(uv * grid);

    float colShift = N(id.x);
    uv.y += colShift;

    id = floor(uv * grid);
    vec3 n = N13(id.x * 35.2 + id.y * 2376.1);
    vec2 st = fract(uv * grid) - vec2(.5, 0);

    float x = n.x - .5;

    float y = UV.y * 20.;
    float wiggle = sin(y + sin(y));
    x += wiggle * (.5 - abs(x)) * (n.z - .5);
    x *= .7;
    float ti = fract(t + n.z);
    y = (Saw(.85, ti) - .5) * .9 + .5;
    vec2 p = vec2(x, y);

    float d = length((st - p) * a.yx);

    float mainDrop = 1. - S(.0, .4, d);

    float r = sqrt(1. - S(y, 1., st.y));
    float cd = abs(st.x - x);
    float trail = 1. - S(.15 * r * r, max(.23 * r, 1e-6), cd);
    float trailFront = S(-.02, .02, st.y - y);
    trail *= trailFront * r * r;

    y = UV.y;
    y = fract(y * 10.) + (st.y - .5);
    float dd = length(st - vec2(x, y));
    float droplets = 1. - S(0., .3, dd);
    float m = mainDrop + droplets * r * trailFront;

    return vec2(m, trail);
}

float StaticDrops(vec2 uv, float t) {
    uv *= 40.;

    vec2 id = floor(uv);
    uv = fract(uv) - .5;
    vec3 n = N13(id.x * 107.45 + id.y * 3543.654);
    vec2 p = (n.xy - .5) * .7;
    float d = length(uv - p);

    float fade = Saw(.025, fract(t + n.z));
    float c = (1. - S(0., .3, d)) * fract(n.z * 10.) * fade;
    return c;
}

vec2 Drops(vec2 uv, float t, float l0, float l1, float l2) {
    float s = StaticDrops(uv, t) * l0;
    vec2 m1 = DropLayer2(uv, t) * l1;
    vec2 m2 = DropLayer2(uv * 1.85, t) * l2;

    float c = s + m1.x + m2.x;
    c = S(.3, 1., c);

    return vec2(c, max(m1.y * l0, m2.y * l1));
}

float N21(vec2 p) {
    p = fract(p * vec2(123.34, 345.45));
    p += dot(p, p + 34.345);
    return fract(p.x * p.y);
}

void main() {
    vec2 uv = (gl_FragCoord.xy - .5 * u_resolution.xy) / u_resolution.y;
    vec2 UV = gl_FragCoord.xy / u_resolution.xy;
    float T = u_time;

    if(u_texture_fill) {
        float screenAspect = u_resolution.x / u_resolution.y;
        float textureAspect = u_tex0_resolution.x / u_tex0_resolution.y;
        float scaleX = 1., scaleY = 1.;
        if(textureAspect > screenAspect )
            scaleX = screenAspect / textureAspect;
        else
            scaleY = textureAspect / screenAspect;
        UV = vec2(scaleX, scaleY) * (UV - 0.5) + 0.5;
    }

    float t = T * .2 * u_speed;

    float rainAmount = clamp(u_intensity, 0., 1.);

    float zoom = u_panning ? -cos(T * .2) : 0.;
    uv *= (.7 + zoom * .3) * u_zoom;

    float staticDrops = S(-.5, 1., rainAmount) * 2. * S(0., .1, rainAmount);
    float layer1 = S(.25, .75, rainAmount);
    float layer2 = S(.0, .5, rainAmount);

    // Do not rely on two independently evaluated hashes cancelling.
    vec2 n = vec2(0.);
    if (u_normal != 0. && rainAmount > 0.) {
        vec2 c = Drops(uv, t, staticDrops, layer1, layer2);
        vec2 e = vec2(.001, 0.) * u_normal;
        float cx = Drops(uv + e, t, staticDrops, layer1, layer2).x;
        float cy = Drops(uv + e.yx, t, staticDrops, layer1, layer2).x;
        n = vec2(cx - c.x, cy - c.x);
    }

    // The centre is tap zero. A constant background must retain its value
    // at every quality level, including the one-tap diagnostic.
    vec2 refracted = UV + n;
    int taps = clamp(u_blur_iterations, 1, 64);
    vec3 col = texture2D(u_tex0, refracted).rgb;
    float angle = N21(gl_FragCoord.xy) * 6.2831;
    for (int m = 1; m < 64; ++m) {
        if (m >= taps) break;
        float radius = sqrt(fract(sin(float(m) * 546.) * 5424.));
        vec2 offset = vec2(sin(angle), cos(angle)) * radius * u_blur_intensity * .01;
        col += texture2D(u_tex0, refracted + offset).rgb;
        angle += 1.;
    }
    col /= float(taps);

    t = (T + 3.) * .5;
    if(u_post_processing) {
        col *= vec3(.8, .9, 1.3);
    }
    float fade = S(0., 10., T);							// fade in at the start

    if(u_lightning) {
        float lightning = sin(t * sin(t * 10.));				// lighting flicker
        lightning *= pow(max(0., sin(t + sin(t))), 10.);		// lightning flash
        col *= 1. + lightning * fade;	// composite lightning
    }
    vec2 centered = UV - .5;
    col *= 1. - dot(centered, centered);

    gl_FragColor = vec4(col * u_brightness, 1);
}
