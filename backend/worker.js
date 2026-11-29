const LANGUAGES = {

    "en-IN": "English",
    "hi-IN": "Hindi",
    "kn-IN": "Kannada",
    "te-IN": "Telugu",
    "ta-IN": "Tamil"

};


export default {

    async fetch(request, env) {

        const url = new URL(request.url);

        const origin = request.headers.get("Origin") || "";

        const allowedOrigins = (
            env.ALLOWED_ORIGINS || ""
        )
            .split(",")
            .map(value => value.trim())
            .filter(Boolean);


        const originAllowed =
            allowedOrigins.includes(origin);


        const headers = {

            "Access-Control-Allow-Origin":
                originAllowed ? origin : "null",

            "Access-Control-Allow-Methods":
                "GET, POST, OPTIONS",

            "Access-Control-Allow-Headers":
                "Content-Type",

            "Vary": "Origin"

        };


        function json(data, status = 200) {

            return new Response(
                JSON.stringify(data),
                {

                    status,

                    headers: {

                        ...headers,

                        "Content-Type": "application/json",

                        "Cache-Control": "no-store"

                    }

                }
            );

        }


        // PREFLIGHT

        if (request.method === "OPTIONS") {

            if (!originAllowed) {

                return new Response(null, {
                    status: 403
                });

            }

            return new Response(null, {

                status: 204,

                headers

            });

        }


        // HEALTH CHECK

        if (
            request.method === "GET" &&
            url.pathname === "/api/health"
        ) {

            return json({

                status: "online",

                service: "SUNO AI",

                configured: Boolean(env.GEMINI_API_KEY)

            });

        }


        // ROUTE CHECK

        if (
            request.method !== "POST" ||
            url.pathname !== "/api/describe"
        ) {

            return json({
                error: "Endpoint not found."
            }, 404);

        }


        // SECURITY

        if (!originAllowed) {

            return json({
                error: "Website origin is not allowed."
            }, 403);

        }


        if (!env.GEMINI_API_KEY) {

            return json({
                error: "Gemini API key is not configured."
            }, 500);

        }


        // REQUEST SIZE

        const contentLength =
            Number(request.headers.get("Content-Length") || 0);

        if (contentLength > 9_000_000) {

            return json({
                error: "Image request is too large."
            }, 413);

        }


        try {

            const body = await request.json();


            const {

                imageBase64,

                mimeType,

                question,

                task,

                language

            } = body;


            // VALIDATION

            if (
                typeof imageBase64 !== "string" ||
                imageBase64.length < 100
            ) {

                return json({
                    error: "A valid image is required."
                }, 400);

            }


            if (imageBase64.length > 8_000_000) {

                return json({
                    error: "Image is too large."
                }, 413);

            }


            const supportedTypes = [

                "image/jpeg",
                "image/png",
                "image/webp"

            ];


            if (!supportedTypes.includes(mimeType)) {

                return json({
                    error: "Unsupported image format."
                }, 400);

            }


            if (!/^[A-Za-z0-9+/]+=*$/.test(imageBase64)) {

                return json({
                    error: "Invalid image data."
                }, 400);

            }


            const selectedLanguage =
                LANGUAGES[language] || "English";


            const selectedTask = [

                "describe",
                "objects",
                "read"

            ].includes(task) ? task : "describe";


            const safeQuestion =
                typeof question === "string"
                    ? question.slice(0, 500)
                    : "Describe this image.";


            const taskInstructions = {

                describe:
                    "Describe the visible surroundings, important objects and overall scene.",

                objects:
                    "Identify the everyday objects that are clearly visible. Explain their appearance and relative positions only when supported by the image.",

                read:
                    "Read and transcribe all clearly visible text. Preserve the original wording. Indicate unclear or unreadable portions rather than guessing."

            };


            const prompt = `

You are SUNO, an AI-powered accessibility assistant
designed primarily for blind and visually impaired
people in India.

Respond in ${selectedLanguage}.

USER QUESTION:
${safeQuestion}

TASK:
${taskInstructions[selectedTask]}

IMPORTANT INSTRUCTIONS:

1. Describe only information supported by the image.
2. Never invent objects, people, text or details.
3. Use simple and natural language.
4. Keep the answer concise and suitable for spoken playback.
5. Describe positions only when clearly visible.
6. If the image is blurry, say so.
7. If text cannot be read, explain that.
8. Distinguish visual observations from assumptions.
9. Do not identify people by name.
10. Do not claim that a road, staircase or route is safe.
11. Never guarantee obstacle detection.
12. Never replace mobility aids or professional assistance.

For safety-related questions, explain uncertainty
and encourage the user to rely on established
mobility aids and appropriate assistance.

Speak in a friendly, calm and respectful manner.

`;


            // GEMINI REQUEST

            const model =
                env.GEMINI_MODEL || "gemini-3.6-flash";


            const apiURL =
                `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;


            const geminiResponse = await fetch(apiURL, {

                method: "POST",

                headers: {

                    "Content-Type": "application/json",

                    "x-goog-api-key": env.GEMINI_API_KEY

                },

                body: JSON.stringify({

                    contents: [

                        {

                            role: "user",

                            parts: [

                                {

                                    inlineData: {

                                        mimeType,

                                        data: imageBase64

                                    }

                                },

                                {

                                    text: prompt

                                }

                            ]

                        }

                    ],

                    generationConfig: {

                        temperature: 0.2,

                        maxOutputTokens: 700

                    }

                })

            });


            const result = await geminiResponse.json();


            if (!geminiResponse.ok) {

                console.error(
                    "Gemini API status:",
                    geminiResponse.status
                );

                return json({

                    error:
                        result?.error?.message ||
                        "Gemini could not analyse the image."

                }, 502);

            }


            const answer = (

                result?.candidates?.[0]?.content?.parts || []

            )

                .map(part => part.text || "")

                .join(" ")

                .trim();


            if (!answer) {

                return json({

                    error:
                        "SUNO could not generate a readable answer."

                }, 502);

            }


            return json({

                answer,

                language: selectedLanguage,

                task: selectedTask

            });


        } catch (error) {

            console.error("SUNO backend error:", error);

            return json({

                error:
                    "Something went wrong. Please try again."

            }, 500);

        }

    }

};
